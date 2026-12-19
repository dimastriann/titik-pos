use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::header::{HeaderMap, HeaderValue};
use reqwest::{Request, Response, StatusCode, Url};
use serde::Deserialize;

use crate::error::CommandError;
use crate::models::{
    CatalogPage, Customer, CustomerPage, PairResponse, ShiftHistoryResponse, ShiftStatusResponse,
    StoredSession,
};

pub(crate) const DEFAULT_BASE_URL: &str = "http://127.0.0.1:8069";

pub fn normalize_base_url(value: &str) -> Result<String, CommandError> {
    let trimmed = value.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err(CommandError::new("VALIDATION", "Server URL is required."));
    }
    let url = Url::parse(trimmed)
        .map_err(|_| CommandError::new("VALIDATION", "Server URL is invalid."))?;
    if !matches!(url.scheme(), "http" | "https") || url.host_str().is_none() {
        return Err(CommandError::new(
            "VALIDATION",
            "Server URL must use http or https.",
        ));
    }
    let host = url.host_str().unwrap_or("");
    let local = matches!(host, "localhost" | "127.0.0.1" | "::1" | "[::1]");
    if url.scheme() == "http" && !local {
        return Err(CommandError::new(
            "VALIDATION",
            "Use HTTPS for non-local servers.",
        ));
    }
    Ok(trimmed.to_string())
}

pub fn normalize_database_name(value: &str) -> Result<String, CommandError> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Ok(String::new());
    }
    if trimmed.len() > 63
        || !trimmed
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '_' | '-'))
    {
        return Err(CommandError::new("VALIDATION", "Database name is invalid."));
    }
    Ok(trimmed.to_string())
}

#[derive(Clone)]
pub struct ApiClient {
    base_url: String,
    client: reqwest::Client,
}

impl Default for ApiClient {
    fn default() -> Self {
        Self::new(DEFAULT_BASE_URL)
    }
}

impl ApiClient {
    pub fn new(base_url: impl Into<String>) -> Self {
        Self::for_database(base_url, None)
    }

    pub fn for_database(base_url: impl Into<String>, database: Option<&str>) -> Self {
        let base_url = base_url.into().trim_end_matches('/').to_string();
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-titikpos-version",
            HeaderValue::from_static(env!("CARGO_PKG_VERSION")),
        );
        headers.insert("x-contract-version", HeaderValue::from_static("1"));
        if let Some(database) = database.map(str::trim).filter(|name| !name.is_empty()) {
            if let Ok(value) = HeaderValue::from_str(database) {
                headers.insert("x-odoo-database", value);
            }
        }
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .default_headers(headers)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { base_url, client }
    }

    async fn send_with_retry(&self, request: Request) -> Result<Response, CommandError> {
        let mut last_error: Option<CommandError> = None;
        for attempt in 0..3u32 {
            let retryable_request = request
                .try_clone()
                .ok_or_else(|| CommandError::new("HTTP", "Request body cannot be retried."))?;
            match self.client.execute(retryable_request).await {
                Ok(response) => {
                    let status = response.status();
                    if status.is_success() || !Self::retryable_status(status) {
                        return self.ensure_success(response).await;
                    }
                    last_error = Some(CommandError::new(
                        format!("HTTP_{}", status.as_u16()),
                        status.to_string(),
                    ));
                }
                Err(err) => last_error = Some(CommandError::from(err)),
            }
            if attempt < 2 {
                let jitter = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .unwrap_or_default()
                    .subsec_nanos()
                    % 100;
                let delay = 150 * (1 << attempt) + jitter as u64;
                tokio::time::sleep(Duration::from_millis(delay)).await;
            }
        }
        Err(last_error.unwrap_or_else(|| CommandError::new("HTTP", "Request failed.")))
    }

    fn retryable_status(status: StatusCode) -> bool {
        status == StatusCode::REQUEST_TIMEOUT
            || status == StatusCode::TOO_MANY_REQUESTS
            || status.is_server_error()
    }

    async fn ensure_success(
        &self,
        response: reqwest::Response,
    ) -> Result<reqwest::Response, CommandError> {
        if response.status().is_success() {
            return Ok(response);
        }

        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        if let Ok(envelope) = serde_json::from_str::<ApiErrorEnvelope>(&body) {
            return Err(CommandError::new(
                envelope.error.code,
                envelope.error.message,
            ));
        }

        Err(CommandError::new(
            format!("HTTP_{}", status.as_u16()),
            if body.is_empty() {
                status.to_string()
            } else {
                body
            },
        ))
    }

    pub async fn health(&self) -> Result<serde_json::Value, CommandError> {
        let request = self
            .client
            .get(format!("{}/api/v1/health", self.base_url))
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn pair(&self, pairing_code: &str) -> Result<StoredSession, CommandError> {
        let body = serde_json::json!({
            "pairing_code": pairing_code,
            "device_info": {
                "platform": std::env::consts::OS,
                "arch": std::env::consts::ARCH,
                "app_version": env!("CARGO_PKG_VERSION"),
            }
        });

        let request = self
            .client
            .post(format!("{}/api/v1/auth/pair", self.base_url))
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        let pair = response.json::<PairResponse>().await?;

        Ok(StoredSession {
            device_uuid: pair.device_uuid,
            device_token: pair.device_token,
        })
    }

    pub async fn fetch_config(
        &self,
        device_token: &str,
    ) -> Result<serde_json::Value, CommandError> {
        let request = self
            .client
            .get(format!("{}/api/v1/config", self.base_url))
            .bearer_auth(device_token)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn create_customer(
        &self,
        device_token: &str,
        name: &str,
        phone: Option<&str>,
        email: Option<&str>,
    ) -> Result<Customer, CommandError> {
        let body = serde_json::json!({
            "name": name,
            "phone": phone,
            "email": email,
        });
        let request = self
            .client
            .post(format!("{}/api/v1/customers", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<Customer>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn fetch_products(
        &self,
        device_token: &str,
        since: Option<&str>,
        limit: u32,
    ) -> Result<CatalogPage, CommandError> {
        let mut request = self
            .client
            .get(format!("{}/api/v1/catalog/products", self.base_url))
            .bearer_auth(device_token)
            .query(&[("limit", limit.to_string())]);

        if let Some(cursor) = since {
            request = request.query(&[("since", cursor)]);
        }

        let response = self.send_with_retry(request.build()?).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<CatalogPage>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn fetch_customers(
        &self,
        device_token: &str,
        since: Option<&str>,
        q: Option<&str>,
        limit: u32,
    ) -> Result<CustomerPage, CommandError> {
        let mut request = self
            .client
            .get(format!("{}/api/v1/customers", self.base_url))
            .bearer_auth(device_token)
            .query(&[("limit", limit.to_string())]);
        if let Some(cursor) = since {
            request = request.query(&[("since", cursor)]);
        }
        if let Some(query) = q {
            request = request.query(&[("q", query)]);
        }
        let response = self.send_with_retry(request.build()?).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<CustomerPage>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn heartbeat(&self, device_token: &str) -> Result<(), CommandError> {
        let request = self
            .client
            .post(format!("{}/api/v1/sync/heartbeat", self.base_url))
            .bearer_auth(device_token)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)?;
        Ok(())
    }

    pub async fn sync_orders(
        &self,
        device_token: &str,
        orders: &[serde_json::Value],
    ) -> Result<serde_json::Value, CommandError> {
        let body = serde_json::json!({ "orders": orders });
        let request = self
            .client
            .post(format!("{}/api/v1/sync/orders", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn sync_returns(
        &self,
        device_token: &str,
        returns: &[serde_json::Value],
    ) -> Result<serde_json::Value, CommandError> {
        let body = serde_json::json!({ "returns": returns });
        let request = self
            .client
            .post(format!("{}/api/v1/sync/returns", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn shift_status(
        &self,
        device_token: &str,
    ) -> Result<ShiftStatusResponse, CommandError> {
        let request = self
            .client
            .get(format!("{}/api/v1/sync/shifts/status", self.base_url))
            .bearer_auth(device_token)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<ShiftStatusResponse>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn shift_history(
        &self,
        device_token: &str,
        limit: u32,
    ) -> Result<ShiftHistoryResponse, CommandError> {
        let request = self
            .client
            .get(format!("{}/api/v1/sync/shifts/history", self.base_url))
            .bearer_auth(device_token)
            .query(&[("limit", limit.to_string())])
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<ShiftHistoryResponse>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn open_shift(
        &self,
        device_token: &str,
        opening_balance: i64,
        notes: Option<&str>,
        session_uuid: &str,
    ) -> Result<serde_json::Value, CommandError> {
        let body = serde_json::json!({
            "opening_balance": opening_balance,
            "notes": notes,
            "session_uuid": session_uuid,
        });
        let request = self
            .client
            .post(format!("{}/api/v1/sync/shifts/open", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn cash_in_out(
        &self,
        device_token: &str,
        movement_type: &str,
        amount: i64,
        reason: Option<&str>,
    ) -> Result<serde_json::Value, CommandError> {
        let body = serde_json::json!({
            "type": movement_type,
            "amount": amount,
            "reason": reason,
        });
        let request = self
            .client
            .post(format!("{}/api/v1/sync/shifts/cash", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn close_shift(
        &self,
        device_token: &str,
        counted_cash: i64,
        payment_methods: &[crate::models::ShiftClosingCount],
        session_uuid: &str,
    ) -> Result<serde_json::Value, CommandError> {
        let body = serde_json::json!({
            "counted_cash": counted_cash,
            "payment_methods": payment_methods,
            "session_uuid": session_uuid,
        });
        let request = self
            .client
            .post(format!("{}/api/v1/sync/shifts/close", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .build()?;
        let response = self.send_with_retry(request).await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
            .await
            .map_err(CommandError::from)
    }
}

#[derive(Debug, Deserialize)]
struct ApiErrorBody {
    code: String,
    message: String,
}

#[derive(Debug, Deserialize)]
struct ApiErrorEnvelope {
    error: ApiErrorBody,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_retryable_statuses() {
        assert!(ApiClient::retryable_status(StatusCode::REQUEST_TIMEOUT));
        assert!(ApiClient::retryable_status(StatusCode::TOO_MANY_REQUESTS));
        assert!(ApiClient::retryable_status(
            StatusCode::INTERNAL_SERVER_ERROR
        ));
        assert!(!ApiClient::retryable_status(StatusCode::BAD_REQUEST));
        assert!(!ApiClient::retryable_status(StatusCode::UNAUTHORIZED));
    }

    #[test]
    fn normalizes_and_validates_base_url() {
        assert_eq!(
            normalize_base_url(" http://127.0.0.1:8069/ ").expect("local"),
            "http://127.0.0.1:8069"
        );
        assert_eq!(
            normalize_base_url("https://pos.example.test/odoo/").expect("remote"),
            "https://pos.example.test/odoo"
        );
        assert_eq!(
            normalize_base_url("http://localhost:8069").expect("localhost"),
            "http://localhost:8069"
        );
        assert!(normalize_base_url("http://pos.example.test").is_err());
        assert!(normalize_base_url("ftp://127.0.0.1").is_err());
        assert!(normalize_base_url("not-a-url").is_err());
    }

    #[test]
    fn normalizes_and_validates_database_name() {
        assert_eq!(
            normalize_database_name(" titikpos_staging ").expect("valid"),
            "titikpos_staging"
        );
        assert_eq!(normalize_database_name("   ").expect("empty"), "");
        assert!(normalize_database_name("bad/name").is_err());
        assert!(normalize_database_name("bad name").is_err());
        assert!(normalize_database_name(&"a".repeat(64)).is_err());
    }

    #[test]
    fn deserializes_shift_history() {
        let payload: ShiftHistoryResponse = serde_json::from_value(serde_json::json!({
            "items": [{
                "id": 41,
                "name": "TitikPOS Dev/00041",
                "state": "closed",
                "cashier_name": "Kasir Pagi",
                "start_at": "2026-12-03 08:00:00",
                "stop_at": "2026-12-03 17:00:00",
                "opening_balance": 50000000,
                "closing_balance": 51000000,
                "closing_difference": 1000,
                "order_count": 3,
                "sales": 1000000
            }]
        }))
        .expect("shift history");
        assert_eq!(payload.items[0].id, 41);
        assert_eq!(payload.items[0].closing_difference, Some(1000));
    }
}
