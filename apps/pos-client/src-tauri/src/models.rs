use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredSession {
    pub device_uuid: String,
    pub device_token: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DeviceSession {
    pub device_uuid: String,
}

impl StoredSession {
    pub fn public(&self) -> DeviceSession {
        DeviceSession {
            device_uuid: self.device_uuid.clone(),
        }
    }
}

#[derive(Debug, Deserialize)]
pub struct PairResponse {
    pub device_uuid: String,
    pub device_token: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: i64,
    pub name: String,
    pub default_code: String,
    pub barcode: String,
    pub price: i64,
    pub currency: String,
    pub tax_ids: Vec<i64>,
    pub category_ids: Vec<i64>,
    pub active: bool,
    pub available_in_pos: bool,
    pub updated_at: String,
}

#[derive(Debug, Deserialize)]
pub struct CatalogPage {
    pub items: Vec<Product>,
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

#[derive(Debug, Serialize)]
pub struct ConfigEnvelope {
    pub data: serde_json::Value,
    pub source: String,
}

#[derive(Debug, Serialize)]
pub struct CatalogSyncResult {
    pub upserted: usize,
    pub pages: u32,
    pub cursor: Option<String>,
    pub total: i64,
}
