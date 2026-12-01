use serde_json::Value;

use crate::api::ApiClient;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::{CatalogSyncResult, ConfigEnvelope};
use crate::task::blocking;

pub(crate) const CONFIG_KEY: &str = "config";
pub(crate) const CURSOR_KEY: &str = "products_cursor";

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

#[cfg(test)]
mod tests {
    use std::path::Path;

    use httpmock::prelude::*;
    use serde_json::json;

    use super::*;

    fn product_json(id: i64, name: &str, price: i64) -> serde_json::Value {
        json!({
            "id": id,
            "name": name,
            "default_code": format!("SKU-{id}"),
            "barcode": "",
            "price": price,
            "currency": "IDR",
            "tax_ids": [],
            "category_ids": [],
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
}
