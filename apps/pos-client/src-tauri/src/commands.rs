use serde_json::Value;
use tauri::State;

use crate::api::ApiClient;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::{CatalogSyncResult, ConfigEnvelope, DeviceSession, Product, StoredSession};
use crate::secrets;
use crate::sync;
use crate::task::blocking;

fn require_session() -> Result<StoredSession, CommandError> {
    secrets::load()?
        .ok_or_else(|| CommandError::new("UNAUTHORIZED", "Perangkat belum dipasangkan."))
}

#[tauri::command]
pub async fn backend_health() -> Result<Value, CommandError> {
    ApiClient::default().health().await
}

#[tauri::command]
pub async fn pair_device(pairing_code: String) -> Result<DeviceSession, CommandError> {
    let code = pairing_code.trim().to_uppercase();
    if code.is_empty() {
        return Err(CommandError::new("VALIDATION", "Kode pairing wajib diisi."));
    }

    let session = ApiClient::default().pair(&code).await?;
    secrets::save(&session)?;
    Ok(session.public())
}

#[tauri::command]
pub fn get_device_session() -> Result<Option<DeviceSession>, CommandError> {
    secrets::load().map(|session| session.map(|stored| stored.public()))
}

#[tauri::command]
pub async fn clear_device_session(db: State<'_, Db>) -> Result<(), CommandError> {
    secrets::clear()?;
    let db = db.inner().clone();
    blocking(move || {
        db.clear_meta(sync::CONFIG_KEY)?;
        db.clear_meta(sync::CURSOR_KEY)?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn load_config(db: State<'_, Db>) -> Result<ConfigEnvelope, CommandError> {
    let session = require_session()?;
    sync::load_config(&ApiClient::default(), db.inner(), &session.device_token).await
}

#[tauri::command]
pub async fn heartbeat() -> Result<(), CommandError> {
    let session = require_session()?;
    ApiClient::default().heartbeat(&session.device_token).await
}

#[tauri::command]
pub async fn sync_catalog(db: State<'_, Db>) -> Result<CatalogSyncResult, CommandError> {
    let session = require_session()?;
    sync::sync_catalog(&ApiClient::default(), db.inner(), &session.device_token).await
}

#[tauri::command]
pub async fn list_products(db: State<'_, Db>) -> Result<Vec<Product>, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.list_products()).await
}
