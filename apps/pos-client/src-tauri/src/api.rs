use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue};
use serde::Deserialize;

use crate::error::CommandError;
use crate::models::{CatalogPage, PairResponse, ShiftStatusResponse, StoredSession};

const DEFAULT_BASE_URL: &str = "http://127.0.0.1:8069";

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
        let base_url = base_url.into().trim_end_matches('/').to_string();
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-titikpos-version",
            HeaderValue::from_static(env!("CARGO_PKG_VERSION")),
        );
        headers.insert("x-contract-version", HeaderValue::from_static("1"));
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .default_headers(headers)
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        Self { base_url, client }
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
        let response = self
            .client
            .get(format!("{}/api/v1/health", self.base_url))
            .send()
            .await?;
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

        let response = self
            .client
            .post(format!("{}/api/v1/auth/pair", self.base_url))
            .json(&body)
            .send()
            .await?;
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
        let response = self
            .client
            .get(format!("{}/api/v1/config", self.base_url))
            .bearer_auth(device_token)
            .send()
            .await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<serde_json::Value>()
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

        let response = request.send().await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<CatalogPage>()
            .await
            .map_err(CommandError::from)
    }

    pub async fn heartbeat(&self, device_token: &str) -> Result<(), CommandError> {
        let response = self
            .client
            .post(format!("{}/api/v1/sync/heartbeat", self.base_url))
            .bearer_auth(device_token)
            .send()
            .await?;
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
        let response = self
            .client
            .post(format!("{}/api/v1/sync/orders", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .send()
            .await?;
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
        let response = self
            .client
            .get(format!("{}/api/v1/sync/shifts/status", self.base_url))
            .bearer_auth(device_token)
            .send()
            .await?;
        let response = self.ensure_success(response).await?;
        response
            .json::<ShiftStatusResponse>()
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
        let response = self
            .client
            .post(format!("{}/api/v1/sync/shifts/open", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .send()
            .await?;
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
        let response = self
            .client
            .post(format!("{}/api/v1/sync/shifts/close", self.base_url))
            .bearer_auth(device_token)
            .json(&body)
            .send()
            .await?;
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
