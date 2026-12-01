use serde_json::Value;
use tauri::State;

use crate::api;
use crate::db::Db;
use crate::error::CommandError;
use crate::models::{CatalogSyncResult, ConfigEnvelope, DeviceSession, Product, StoredSession};
use crate::secrets;

const CONFIG_KEY: &str = "config";
const CURSOR_KEY: &str = "products_cursor";

fn require_session() -> Result<StoredSession, CommandError> {
    secrets::load()?
        .ok_or_else(|| CommandError::new("UNAUTHORIZED", "Perangkat belum dipasangkan."))
}

async fn blocking<T, F>(f: F) -> Result<T, CommandError>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, CommandError> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|err| CommandError::new("RUNTIME", err.to_string()))?
}

#[tauri::command]
pub async fn backend_health() -> Result<Value, CommandError> {
    api::health().await
}

#[tauri::command]
pub async fn pair_device(pairing_code: String) -> Result<DeviceSession, CommandError> {
    let code = pairing_code.trim().to_uppercase();
    if code.is_empty() {
        return Err(CommandError::new("VALIDATION", "Kode pairing wajib diisi."));
    }

    let session = api::pair(&code).await?;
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
        db.clear_meta(CONFIG_KEY)?;
        db.clear_meta(CURSOR_KEY)?;
        Ok(())
    })
    .await
}

#[tauri::command]
pub async fn load_config(db: State<'_, Db>) -> Result<ConfigEnvelope, CommandError> {
    let session = require_session()?;
    match api::fetch_config(&session.device_token).await {
        Ok(data) => {
            let cache_value = data.to_string();
            let db = db.inner().clone();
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
            let db = db.inner().clone();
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

#[tauri::command]
pub async fn sync_catalog(db: State<'_, Db>) -> Result<CatalogSyncResult, CommandError> {
    let session = require_session()?;
    let db_handle = db.inner().clone();
    let mut cursor = blocking(move || db_handle.get_meta(CURSOR_KEY)).await?;
    let mut pages = 0u32;
    let mut upserted = 0usize;

    loop {
        let page = api::fetch_products(&session.device_token, cursor.as_deref(), 100).await?;
        let count = page.items.len();
        let items = page.items;
        let db_handle = db.inner().clone();
        blocking(move || db_handle.upsert_products(&items)).await?;
        upserted += count;
        pages += 1;

        let next = page.next_cursor;
        if let Some(next_cursor) = next.as_ref() {
            let db_handle = db.inner().clone();
            let value = next_cursor.clone();
            blocking(move || db_handle.set_meta(CURSOR_KEY, &value)).await?;
        }

        let same_cursor = next.as_deref() == cursor.as_deref();
        if !page.has_more || next.is_none() || same_cursor {
            let final_cursor = next.or(cursor);
            let db_handle = db.inner().clone();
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
            let db_handle = db.inner().clone();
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

#[tauri::command]
pub async fn list_products(db: State<'_, Db>) -> Result<Vec<Product>, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.list_products()).await
}
