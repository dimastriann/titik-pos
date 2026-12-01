use std::time::Duration;

use serde::Deserialize;

use crate::error::CommandError;
use crate::models::{CatalogPage, PairResponse, StoredSession};

const BASE_URL: &str = "http://127.0.0.1:8069";

fn client() -> Result<reqwest::Client, CommandError> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(CommandError::from)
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

async fn ensure_success(response: reqwest::Response) -> Result<reqwest::Response, CommandError> {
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

pub async fn health() -> Result<serde_json::Value, CommandError> {
    let response = client()?
        .get(format!("{BASE_URL}/api/v1/health"))
        .send()
        .await?;
    let response = ensure_success(response).await?;
    response
        .json::<serde_json::Value>()
        .await
        .map_err(CommandError::from)
}

pub async fn pair(pairing_code: &str) -> Result<StoredSession, CommandError> {
    let body = serde_json::json!({
        "pairing_code": pairing_code,
        "device_info": {
            "platform": std::env::consts::OS,
            "arch": std::env::consts::ARCH,
            "app_version": env!("CARGO_PKG_VERSION"),
        }
    });

    let response = client()?
        .post(format!("{BASE_URL}/api/v1/auth/pair"))
        .json(&body)
        .send()
        .await?;
    let response = ensure_success(response).await?;
    let pair = response.json::<PairResponse>().await?;

    Ok(StoredSession {
        device_uuid: pair.device_uuid,
        device_token: pair.device_token,
    })
}

pub async fn fetch_config(device_token: &str) -> Result<serde_json::Value, CommandError> {
    let response = client()?
        .get(format!("{BASE_URL}/api/v1/config"))
        .bearer_auth(device_token)
        .send()
        .await?;
    let response = ensure_success(response).await?;
    response
        .json::<serde_json::Value>()
        .await
        .map_err(CommandError::from)
}

pub async fn fetch_products(
    device_token: &str,
    since: Option<&str>,
    limit: u32,
) -> Result<CatalogPage, CommandError> {
    let mut request = client()?
        .get(format!("{BASE_URL}/api/v1/catalog/products"))
        .bearer_auth(device_token)
        .query(&[("limit", limit.to_string())]);

    if let Some(cursor) = since {
        request = request.query(&[("since", cursor)]);
    }

    let response = request.send().await?;
    let response = ensure_success(response).await?;
    response
        .json::<CatalogPage>()
        .await
        .map_err(CommandError::from)
}
