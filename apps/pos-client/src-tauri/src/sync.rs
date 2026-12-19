use serde_json::Value;

use crate::api::ApiClient;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::{CatalogSyncResult, ConfigEnvelope, Customer, SyncSummary};
use crate::task::blocking;

pub(crate) const API_BASE_URL_KEY: &str = "api_base_url";
pub(crate) const DATABASE_KEY: &str = "odoo_database";
pub(crate) const CONFIG_KEY: &str = "config";
pub(crate) const CURSOR_KEY: &str = "products_cursor";
pub(crate) const CUSTOMER_KEY: &str = "customers";

pub async fn load_config(
    client: &ApiClient,
    db: &Db,
    device_token: &str,
) -> Result<ConfigEnvelope, CommandError> {
    match client.fetch_config(device_token).await {
        Ok(data) => {
            let cache_value = data.to_string();
            let db = db.clone();
            blocking(move || db.set_meta(CONFIG_KEY, &cache_value)).await?;
            Ok(ConfigEnvelope {
                data,
                source: "network".to_string(),
            })
        }
        Err(err) => {
            if matches!(err.code.as_str(), "UNAUTHORIZED" | "FORBIDDEN") {
                return Err(err);
            }
            let db = db.clone();
            let cached = blocking(move || db.get_meta(CONFIG_KEY)).await?;
            if let Some(raw) = cached {
                if let Ok(data) = serde_json::from_str::<Value>(&raw) {
                    return Ok(ConfigEnvelope {
                        data,
                        source: "cache".to_string(),
                    });
                }
            }
            Err(err)
        }
    }
}

pub async fn sync_catalog(
    client: &ApiClient,
    db: &Db,
    device_token: &str,
) -> Result<CatalogSyncResult, CommandError> {
    let db_handle = db.clone();
    let mut cursor = blocking(move || db_handle.get_meta(CURSOR_KEY)).await?;
    let db_handle = db.clone();
    if blocking(move || db_handle.has_missing_tax_details()).await? {
        cursor = None;
        let db_handle = db.clone();
        blocking(move || db_handle.clear_meta(CURSOR_KEY)).await?;
    }
    let mut pages = 0u32;
    let mut upserted = 0usize;

    loop {
        let page = client
            .fetch_products(device_token, cursor.as_deref(), 100)
            .await?;
        let count = page.items.len();
        let items = page.items;
        let db_handle = db.clone();
        blocking(move || db_handle.upsert_products(&items)).await?;
        upserted += count;
        pages += 1;

        let next = page.next_cursor;
        if let Some(next_cursor) = next.as_ref() {
            let db_handle = db.clone();
            let value = next_cursor.clone();
            blocking(move || db_handle.set_meta(CURSOR_KEY, &value)).await?;
        }

        let same_cursor = next.as_deref() == cursor.as_deref();
        if !page.has_more || next.is_none() || same_cursor {
            let final_cursor = next.or(cursor);
            let db_handle = db.clone();
            let total = blocking(move || db_handle.count_products()).await?;
            return Ok(CatalogSyncResult {
                upserted,
                pages,
                cursor: final_cursor,
                total,
            });
        }

        cursor = next;
        if pages >= 200 {
            let db_handle = db.clone();
            let total = blocking(move || db_handle.count_products()).await?;
            return Ok(CatalogSyncResult {
                upserted,
                pages,
                cursor,
                total,
            });
        }
    }
}

pub async fn sync_customers(
    client: &ApiClient,
    db: &Db,
    device_token: &str,
) -> Result<usize, CommandError> {
    let mut cursor: Option<String> = None;
    let mut customers: Vec<Customer> = Vec::new();
    let mut pages = 0u32;

    loop {
        let page = client
            .fetch_customers(device_token, cursor.as_deref(), None, 100)
            .await?;
        customers.extend(page.items);
        pages += 1;
        let next = page.next_cursor;
        if !page.has_more || next.is_none() || next.as_deref() == cursor.as_deref() || pages >= 200
        {
            break;
        }
        cursor = next;
    }

    let value = serde_json::to_string(&customers)?;
    let db_handle = db.clone();
    blocking(move || db_handle.set_meta(CUSTOMER_KEY, &value)).await?;
    Ok(customers.len())
}

pub fn load_customers(db: &Db) -> Result<Vec<Customer>, CommandError> {
    let raw = db
        .get_meta(CUSTOMER_KEY)?
        .unwrap_or_else(|| "[]".to_string());
    Ok(serde_json::from_str(&raw).unwrap_or_default())
}

pub async fn sync_pending_orders(
    client: &ApiClient,
    db: &Db,
    device_token: &str,
) -> Result<SyncSummary, CommandError> {
    let db_handle = db.clone();
    let pending_orders = blocking(move || db_handle.pending_orders()).await?;
    let mut synced = 0usize;
    let mut needs_review = 0usize;

    for order in pending_orders {
        let payload = serde_json::from_str::<Value>(&order.payload)?;
        match client.sync_orders(device_token, &[payload]).await {
            Ok(response) => {
                let result = response["results"]
                    .as_array()
                    .and_then(|results| results.first());
                let status = result
                    .and_then(|item| item["status"].as_str())
                    .unwrap_or("rejected");
                if status == "accepted" || status == "duplicate" {
                    let server_order_id = result.and_then(|item| item["server_order_id"].as_i64());
                    let server_name = result
                        .and_then(|item| item["server_name"].as_str())
                        .map(str::to_string);
                    let server_reference = result
                        .and_then(|item| item["server_reference"].as_str())
                        .map(str::to_string);
                    let server_line_ids = result
                        .and_then(|item| item["line_ids"].as_array())
                        .map(|values| values.iter().filter_map(Value::as_i64).collect::<Vec<_>>())
                        .unwrap_or_default();
                    let db_handle = db.clone();
                    let id = order.id.clone();
                    blocking(move || {
                        db_handle.mark_order_synced(
                            &id,
                            server_order_id,
                            server_name.as_deref(),
                            server_reference.as_deref(),
                        )?;
                        db_handle.mark_order_lines_synced(&id, &server_line_ids)
                    })
                    .await?;
                    synced += 1;
                } else {
                    let message = result
                        .and_then(|item| item["message"].as_str())
                        .unwrap_or("Order rejected.")
                        .to_string();
                    let code = result
                        .and_then(|item| item["code"].as_str())
                        .map(str::to_string);
                    let db_handle = db.clone();
                    let id = order.id.clone();
                    blocking(move || {
                        db_handle.mark_order_needs_review(&id, &message, code.as_deref())
                    })
                    .await?;
                    needs_review += 1;
                }
            }
            Err(err) => {
                let db_handle = db.clone();
                let id = order.id.clone();
                let message = err.message.clone();
                let code = err.code.clone();
                blocking(move || db_handle.mark_order_sync_error(&id, &message, Some(&code)))
                    .await?;
            }
        }
    }

    let db_handle = db.clone();
    let pending = blocking(move || db_handle.pending_order_count()).await?;
    Ok(SyncSummary {
        synced,
        needs_review,
        pending: pending as usize,
    })
}

pub async fn sync_pending_returns(
    client: &ApiClient,
    db: &Db,
    device_token: &str,
) -> Result<SyncSummary, CommandError> {
    let db_handle = db.clone();
    let pending_returns = blocking(move || db_handle.pending_returns()).await?;
    let mut synced = 0usize;
    let mut needs_review = 0usize;

    for item in pending_returns {
        let payload = serde_json::from_str::<Value>(&item.payload)?;
        match client.sync_returns(device_token, &[payload]).await {
            Ok(response) => {
                let result = response["results"]
                    .as_array()
                    .and_then(|results| results.first());
                let status = result
                    .and_then(|entry| entry["status"].as_str())
                    .unwrap_or("rejected");
                if status == "accepted" || status == "duplicate" {
                    let server_order_id =
                        result.and_then(|entry| entry["server_order_id"].as_i64());
                    let server_name = result
                        .and_then(|entry| entry["server_name"].as_str())
                        .map(str::to_string);
                    let server_reference = result
                        .and_then(|entry| entry["server_reference"].as_str())
                        .map(str::to_string);
                    let db_handle = db.clone();
                    let id = item.id.clone();
                    blocking(move || {
                        db_handle.mark_return_synced(
                            &id,
                            server_order_id,
                            server_name.as_deref(),
                            server_reference.as_deref(),
                        )
                    })
                    .await?;
                    synced += 1;
                } else {
                    let message = result
                        .and_then(|entry| entry["message"].as_str())
                        .unwrap_or("Refund rejected.")
                        .to_string();
                    let db_handle = db.clone();
                    let id = item.id.clone();
                    blocking(move || db_handle.mark_return_rejected(&id, &message)).await?;
                    needs_review += 1;
                }
            }
            Err(err) => {
                let db_handle = db.clone();
                let id = item.id.clone();
                let message = err.message.clone();
                blocking(move || db_handle.mark_return_error(&id, &message)).await?;
            }
        }
    }

    let db_handle = db.clone();
    let pending = blocking(move || db_handle.pending_returns()).await?.len();
    Ok(SyncSummary {
        synced,
        needs_review,
        pending,
    })
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use httpmock::prelude::*;
    use serde_json::json;

    use super::*;
    use crate::models::{CheckoutLine, CheckoutPayment, CheckoutRequest, Product};

    fn checkout_request() -> CheckoutRequest {
        CheckoutRequest {
            lines: vec![CheckoutLine {
                product_id: 1,
                name: "Kopi Susu".to_string(),
                qty: 1.0,
                unit_price: 2400000,
                tax_ids: vec![5],
                discount: 0.0,
                subtotal: 2400000,
                tax: 264000,
                total: 2664000,
            }],
            payments: vec![CheckoutPayment {
                payment_method_id: 1,
                method: "cash".to_string(),
                amount: 2664000,
                reference: None,
            }],
            subtotal: 2400000,
            discount: 0,
            tax: 264000,
            total: 2664000,
            tendered: 3000000,
            note: String::new(),
            customer_id: None,
            order_discount: None,
        }
    }

    fn product_json(id: i64, name: &str, price: i64) -> serde_json::Value {
        json!({
            "id": id,
            "name": name,
            "default_code": format!("SKU-{id}"),
            "barcode": "",
            "price": price,
            "currency": "IDR",
            "tax_ids": [],
            "taxes": [],
            "category_ids": [],
            "category_names": [],
            "active": true,
            "available_in_pos": true,
            "updated_at": "2026-12-01 08:00:00"
        })
    }

    #[tokio::test]
    async fn api_client_pairs_and_reads_config() {
        let server = MockServer::start();
        let pair = server.mock(|when, then| {
            when.method(POST).path("/api/v1/auth/pair");
            then.status(200).json_body(json!({
                "device_uuid": "device-uuid",
                "device_token": "device-token"
            }));
        });
        let config = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/config")
                .header("authorization", "Bearer device-token");
            then.status(200).json_body(json!({
                "outlet": {"id": 1, "name": "Mock Outlet"}
            }));
        });

        let client = ApiClient::new(server.base_url());
        let session = client.pair("CODE").await.expect("pair");
        assert_eq!(session.device_uuid, "device-uuid");
        assert_eq!(session.device_token, "device-token");

        let data = client
            .fetch_config(&session.device_token)
            .await
            .expect("config");
        assert_eq!(data["outlet"]["name"], "Mock Outlet");
        pair.assert();
        config.assert();
    }

    #[tokio::test]
    async fn api_client_sends_heartbeat() {
        let server = MockServer::start();
        let heartbeat = server.mock(|when, then| {
            when.method(POST)
                .path("/api/v1/sync/heartbeat")
                .header("authorization", "Bearer device-token");
            then.status(200).json_body(json!({
                "status": "ok",
                "lease_until": "2026-12-01 08:10:00"
            }));
        });

        let client = ApiClient::new(server.base_url());
        client.heartbeat("device-token").await.expect("heartbeat");
        heartbeat.assert();
    }

    #[tokio::test]
    async fn api_client_reads_cash_closing_suggestion() {
        let server = MockServer::start();
        let status = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/sync/shifts/status")
                .header("authorization", "Bearer device-token");
            then.status(200).json_body(json!({
                "status": "open",
                "previous_closing_balance": 50000000,
                "closing": null,
                "session": {
                    "id": 130,
                    "name": "TitikPOS Dev/00130",
                    "state": "opened",
                    "config_id": 1,
                    "currency": "IDR",
                    "opening_balance": 57992000,
                    "cash_sales": 25530000,
                    "suggested_cash": 83522000
                }
            }));
        });
        let client = ApiClient::new(server.base_url());

        let response = client
            .shift_status("device-token")
            .await
            .expect("shift status");
        assert_eq!(response.previous_closing_balance, 50000000);
        assert!(response.closing.is_none());
        let session = response.session.expect("session");
        assert_eq!(session.opening_balance, 57992000);
        assert_eq!(session.cash_sales, Some(25530000));
        assert_eq!(session.suggested_cash, Some(83522000));
        status.assert();
    }

    #[tokio::test]
    async fn load_config_falls_back_to_cache_on_server_error() {
        let server = MockServer::start();
        server.mock(|when, then| {
            when.method(GET).path("/api/v1/config");
            then.status(500).json_body(json!({
                "error": {"code": "SERVER_ERROR", "message": "down"}
            }));
        });
        let db = Db::open(Path::new(":memory:")).expect("open db");
        db.set_meta(CONFIG_KEY, r#"{"outlet":{"id":1,"name":"Cached"}}"#)
            .expect("seed cache");

        let client = ApiClient::new(server.base_url());
        let result = load_config(&client, &db, "token").await.expect("config");
        assert_eq!(result.source, "cache");
        assert_eq!(result.data["outlet"]["name"], "Cached");
    }

    #[tokio::test]
    async fn load_config_rejects_unauthorized_even_with_cache() {
        let server = MockServer::start();
        server.mock(|when, then| {
            when.method(GET).path("/api/v1/config");
            then.status(401).json_body(json!({
                "error": {"code": "UNAUTHORIZED", "message": "invalid token"}
            }));
        });
        let db = Db::open(Path::new(":memory:")).expect("open db");
        db.set_meta(CONFIG_KEY, r#"{"outlet":{"id":1,"name":"Cached"}}"#)
            .expect("seed cache");

        let client = ApiClient::new(server.base_url());
        let error = load_config(&client, &db, "token")
            .await
            .expect_err("should reject");
        assert_eq!(error.code, "UNAUTHORIZED");
    }

    #[tokio::test]
    async fn sync_customers_persists_cache() {
        let server = MockServer::start();
        let mock = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/customers")
                .query_param("limit", "100");
            then.status(200).json_body(json!({
                "items": [{
                    "id": 7,
                    "name": "Pelanggan",
                    "phone": "08123",
                    "email": "",
                    "active": true,
                    "updated_at": "2026-12-01 08:00:00"
                }],
                "next_cursor": null,
                "has_more": false
            }));
        });
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let client = ApiClient::new(server.base_url());

        let count = sync_customers(&client, &db, "token").await.expect("sync");
        let cached = load_customers(&db).expect("cache");
        assert_eq!(count, 1);
        assert_eq!(cached[0].id, 7);
        assert_eq!(cached[0].name, "Pelanggan");
        mock.assert();
    }

    #[tokio::test]
    async fn sync_catalog_paginates_and_persists() {
        let server = MockServer::start();
        let second_page = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/catalog/products")
                .query_param("limit", "100")
                .query_param("since", "cursor-1");
            then.status(200).json_body(json!({
                "items": [product_json(2, "Teh", 1800000)],
                "next_cursor": "cursor-2",
                "has_more": false
            }));
        });
        let first_page = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/catalog/products")
                .query_param("limit", "100");
            then.status(200).json_body(json!({
                "items": [product_json(1, "Kopi Susu", 2400000)],
                "next_cursor": "cursor-1",
                "has_more": true
            }));
        });
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let client = ApiClient::new(server.base_url());

        let result = sync_catalog(&client, &db, "token").await.expect("sync");
        assert_eq!(result.upserted, 2);
        assert_eq!(result.pages, 2);
        assert_eq!(result.total, 2);
        assert_eq!(result.cursor.as_deref(), Some("cursor-2"));

        let products = db.list_products().expect("list");
        assert_eq!(products.len(), 2);
        assert_eq!(products[0].name, "Kopi Susu");
        assert_eq!(products[1].name, "Teh");
        assert_eq!(
            db.get_meta(CURSOR_KEY).expect("cursor"),
            Some("cursor-2".to_string())
        );
        first_page.assert();
        second_page.assert();
    }

    #[tokio::test]
    async fn api_client_sends_odoo_database_header() {
        let server = MockServer::start();
        let config = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/config")
                .header("authorization", "Bearer device-token")
                .header("x-odoo-database", "titikpos_staging");
            then.status(200).json_body(json!({
                "outlet": {"id": 1, "name": "Staging Outlet"}
            }));
        });

        let client = ApiClient::for_database(server.base_url(), Some("titikpos_staging"));
        let data = client.fetch_config("device-token").await.expect("config");
        assert_eq!(data["outlet"]["name"], "Staging Outlet");
        config.assert();
    }

    #[tokio::test]
    async fn load_config_caches_network_response() {
        let server = MockServer::start();
        server.mock(|when, then| {
            when.method(GET).path("/api/v1/config");
            then.status(200).json_body(json!({
                "outlet": {"id": 2, "name": "Network Outlet"}
            }));
        });
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let client = ApiClient::new(server.base_url());

        let result = load_config(&client, &db, "token").await.expect("config");
        assert_eq!(result.source, "network");
        assert_eq!(result.data["outlet"]["name"], "Network Outlet");
        assert!(db.get_meta(CONFIG_KEY).expect("cache").is_some());
    }

    #[tokio::test]
    async fn sync_catalog_refreshes_completely_when_tax_details_are_missing() {
        let server = MockServer::start();
        let full_sync = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/catalog/products")
                .query_param("limit", "100");
            then.status(200).json_body(json!({
                "items": [{
                    "id": 1,
                    "name": "Kopi Susu",
                    "default_code": "SKU-1",
                    "barcode": "",
                    "price": 2400000,
                    "currency": "IDR",
                    "tax_ids": [5],
                    "taxes": [{
                        "id": 5,
                        "name": "PPN 11%",
                        "amount": 11,
                        "amount_type": "percent",
                        "price_include": false,
                        "include_base_amount": false
                    }],
                    "category_ids": [],
                    "category_names": [],
                    "active": true,
                    "available_in_pos": true,
                    "updated_at": "2026-12-01 08:00:00"
                }],
                "next_cursor": "cursor-new",
                "has_more": false
            }));
        });

        let db = Db::open(Path::new(":memory:")).expect("open db");
        let mut stale: Product =
            serde_json::from_value(product_json(1, "Kopi Susu", 2400000)).expect("product");
        stale.tax_ids = vec![5];
        db.upsert_products(&[stale]).expect("insert stale");
        db.set_meta(CURSOR_KEY, "stale-cursor").expect("cursor");
        let client = ApiClient::new(server.base_url());

        let result = sync_catalog(&client, &db, "token").await.expect("sync");
        assert_eq!(result.upserted, 1);
        full_sync.assert();
        let products = db.list_products().expect("products");
        assert_eq!(products[0].taxes.len(), 1);
        assert_eq!(products[0].taxes[0].amount, 11.0);
        assert!(!db.has_missing_tax_details().expect("missing"));
    }

    #[tokio::test]
    async fn sync_pending_orders_marks_accepted_order() {
        let server = MockServer::start();
        let sync = server.mock(|when, then| {
            when.method(POST)
                .path("/api/v1/sync/orders")
                .header("authorization", "Bearer device-token");
            then.status(200).json_body(json!({
                "results": [{
                    "id": "order-1",
                    "status": "accepted",
                    "server_order_id": 42,
                    "server_name": "POS/0042",
                    "server_reference": "260-1-000042",
                    "state": "paid"
                }]
            }));
        });
        let db = Db::open(Path::new(":memory:")).expect("open db");
        db.create_order(
            &checkout_request(),
            "order-1",
            "1",
            "device-a",
            "2026-12-01 08:00:00",
            None,
        )
        .expect("create order");
        let client = ApiClient::new(server.base_url());

        let summary = sync_pending_orders(&client, &db, "device-token")
            .await
            .expect("sync");
        assert_eq!(summary.synced, 1);
        assert_eq!(summary.needs_review, 0);
        assert_eq!(summary.pending, 0);
        assert!(db.pending_orders().expect("pending").is_empty());
        sync.assert();
    }

    #[tokio::test]
    async fn smoke_pair_shift_checkout_refund_close() {
        let server = MockServer::start();
        let pair = server.mock(|when, then| {
            when.method(POST).path("/api/v1/auth/pair");
            then.status(200).json_body(json!({
                "device_uuid": "device-smoke",
                "device_token": "token-smoke"
            }));
        });
        let config = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/config")
                .header("authorization", "Bearer token-smoke");
            then.status(200).json_body(json!({
                "outlet": {"id": 1, "name": "Smoke Outlet"},
                "permissions": {"can_close_shift": true}
            }));
        });
        let catalog = server.mock(|when, then| {
            when.method(GET)
                .path("/api/v1/catalog/products")
                .query_param("limit", "100")
                .header("authorization", "Bearer token-smoke");
            then.status(200).json_body(json!({
                "items": [{
                    "id": 1,
                    "name": "Kopi Susu",
                    "default_code": "SKU-1",
                    "barcode": "",
                    "price": 2400000,
                    "currency": "IDR",
                    "tax_ids": [5],
                    "taxes": [{
                        "id": 5,
                        "name": "PPN 11%",
                        "amount": 11,
                        "amount_type": "percent",
                        "price_include": false,
                        "include_base_amount": false
                    }],
                    "category_ids": [],
                    "category_names": [],
                    "active": true,
                    "available_in_pos": true,
                    "updated_at": "2026-12-01 08:00:00"
                }],
                "next_cursor": "cursor-smoke",
                "has_more": false
            }));
        });
        let open_shift = server.mock(|when, then| {
            when.method(POST)
                .path("/api/v1/sync/shifts/open")
                .header("authorization", "Bearer token-smoke");
            then.status(200).json_body(json!({"status": "open"}));
        });
        let order_push = server.mock(|when, then| {
            when.method(POST)
                .path("/api/v1/sync/orders")
                .header("authorization", "Bearer token-smoke");
            then.status(200).json_body(json!({
                "results": [{
                    "id": "order-smoke",
                    "status": "accepted",
                    "server_order_id": 42,
                    "server_name": "POS/0042",
                    "server_reference": "260-1-000042",
                    "line_ids": [501],
                    "state": "paid"
                }]
            }));
        });
        let return_push = server.mock(|when, then| {
            when.method(POST)
                .path("/api/v1/sync/returns")
                .header("authorization", "Bearer token-smoke");
            then.status(200).json_body(json!({
                "results": [{
                    "id": "return-smoke",
                    "status": "accepted",
                    "server_order_id": 43,
                    "server_name": "POS/REF/0043",
                    "server_reference": "260-1-000043"
                }]
            }));
        });
        let close_shift = server.mock(|when, then| {
            when.method(POST)
                .path("/api/v1/sync/shifts/close")
                .header("authorization", "Bearer token-smoke");
            then.status(200).json_body(json!({"status": "closed"}));
        });

        let client = ApiClient::new(server.base_url());
        let session = client.pair("PAIR-SMOKE").await.expect("pair");
        let token = session.device_token.as_str();
        let db = Db::open(Path::new(":memory:")).expect("open db");

        let config_envelope = load_config(&client, &db, token).await.expect("config");
        assert_eq!(config_envelope.source, "network");
        let catalog_result = sync_catalog(&client, &db, token).await.expect("catalog");
        assert_eq!(catalog_result.upserted, 1);
        assert_eq!(catalog_result.total, 1);
        assert!(!db.has_missing_tax_details().expect("tax details"));

        let shift = client
            .open_shift(token, 500_000, Some("smoke"), "session-open-smoke")
            .await
            .expect("open shift");
        assert_eq!(shift["status"], "open");

        let created = db
            .create_order(
                &checkout_request(),
                "order-smoke",
                "1",
                "device-smoke",
                "2026-12-01 08:00:00",
                None,
            )
            .expect("checkout");
        assert_eq!(created.status, "pending");
        assert_eq!(db.pending_order_count().expect("pending"), 1);

        let synced = sync_pending_orders(&client, &db, token)
            .await
            .expect("sync orders");
        assert_eq!(synced.synced, 1);
        assert_eq!(synced.pending, 0);
        assert_eq!(
            db.order_status("order-smoke").expect("status").as_deref(),
            Some("synced")
        );

        let detail = db.get_order_detail("order-smoke").expect("detail");
        assert_eq!(detail.server_name.as_deref(), Some("POS/0042"));
        assert_eq!(detail.lines[0].server_line_id, Some(501));

        let refund = db
            .create_return(
                "return-smoke",
                "order-smoke",
                "Wrong item",
                &[501],
                "2026-12-01 08:05:00",
            )
            .expect("refund request");
        assert_eq!(refund.status, "pending");
        let refunded = sync_pending_returns(&client, &db, token)
            .await
            .expect("sync returns");
        assert_eq!(refunded.synced, 1);
        assert_eq!(refunded.pending, 0);
        assert!(db.pending_returns().expect("pending returns").is_empty());

        let closed = client
            .close_shift(
                token,
                500_000,
                &[crate::models::ShiftClosingCount {
                    payment_method_id: 1,
                    amount: 500_000,
                }],
                "session-close-smoke",
            )
            .await
            .expect("close shift");
        assert_eq!(closed["status"], "closed");

        pair.assert();
        config.assert();
        catalog.assert();
        open_shift.assert();
        order_push.assert();
        return_push.assert();
        close_shift.assert();
    }
}
