use std::io::Write;
use std::net::{TcpStream, ToSocketAddrs};
use std::path::PathBuf;
use std::time::Duration;

use chrono::{NaiveDate, Utc};
use serde_json::Value;
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindowBuilder};
use uuid::Uuid;

use crate::api::{normalize_base_url, normalize_database_name, ApiClient, DEFAULT_BASE_URL};
use crate::db::Db;
use crate::error::CommandError;
use crate::escpos::{self, ReceiptData};
use crate::models::{
    BackupFile, CatalogSyncResult, CheckoutRequest, ConfigEnvelope, Customer,
    CustomerDisplayPayload, DeviceSession, HeldOrder, HoldOrderRequest, LocalOrder, OrderDetail,
    OrderSummary, PrinterProfile, Product, ShiftHistoryResponse, ShiftStatusResponse,
    StoredSession, SyncSummary,
};
use crate::secrets;
use crate::sync;
use crate::task::blocking;

fn require_session() -> Result<StoredSession, CommandError> {
    secrets::load()?
        .ok_or_else(|| CommandError::new("UNAUTHORIZED", "Perangkat belum dipasangkan."))
}

fn outlet_id(db: &Db) -> Result<String, CommandError> {
    let outlet = db
        .get_meta("config")?
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|config| config["outlet"]["id"].as_i64())
        .map(|id| id.to_string())
        .unwrap_or_else(|| "0".to_string());
    Ok(outlet)
}

fn device_id(session: &StoredSession) -> String {
    session.device_uuid.chars().take(8).collect::<String>()
}

fn stored_api_base_url(db: &Db) -> String {
    db.get_meta(sync::API_BASE_URL_KEY)
        .ok()
        .flatten()
        .and_then(|value| normalize_base_url(&value).ok())
        .unwrap_or_else(|| DEFAULT_BASE_URL.to_string())
}

fn stored_database_name(db: &Db) -> Option<String> {
    db.get_meta(sync::DATABASE_KEY)
        .ok()
        .flatten()
        .and_then(|value| normalize_database_name(&value).ok())
        .filter(|value| !value.is_empty())
}

fn stored_connection(db: &Db) -> (String, Option<String>) {
    (stored_api_base_url(db), stored_database_name(db))
}

fn api_client(db: &Db) -> ApiClient {
    let (base_url, database) = stored_connection(db);
    ApiClient::for_database(base_url, database.as_deref())
}

#[tauri::command]
pub async fn get_api_base_url(db: State<'_, Db>) -> Result<String, CommandError> {
    let db_handle = db.inner().clone();
    blocking(move || Ok(stored_api_base_url(&db_handle))).await
}

#[tauri::command]
pub async fn set_api_base_url(url: String, db: State<'_, Db>) -> Result<String, CommandError> {
    let normalized = normalize_base_url(&url)?;
    let value = normalized.clone();
    let db_handle = db.inner().clone();
    blocking(move || db_handle.set_meta(sync::API_BASE_URL_KEY, &value)).await?;
    Ok(normalized)
}

#[tauri::command]
pub async fn get_odoo_database(db: State<'_, Db>) -> Result<String, CommandError> {
    let db_handle = db.inner().clone();
    blocking(move || Ok(stored_database_name(&db_handle).unwrap_or_default())).await
}

#[tauri::command]
pub async fn set_odoo_database(
    database: String,
    db: State<'_, Db>,
) -> Result<String, CommandError> {
    let normalized = normalize_database_name(&database)?;
    let value = normalized.clone();
    let db_handle = db.inner().clone();
    blocking(move || {
        if value.is_empty() {
            db_handle.clear_meta(sync::DATABASE_KEY)
        } else {
            db_handle.set_meta(sync::DATABASE_KEY, &value)
        }
    })
    .await?;
    Ok(normalized)
}

#[tauri::command]
pub async fn backend_health(db: State<'_, Db>) -> Result<Value, CommandError> {
    let db_handle = db.inner().clone();
    let (base_url, database) = blocking(move || Ok(stored_connection(&db_handle))).await?;
    ApiClient::for_database(base_url, database.as_deref())
        .health()
        .await
}

#[tauri::command]
pub async fn pair_device(
    pairing_code: String,
    db: State<'_, Db>,
) -> Result<DeviceSession, CommandError> {
    let code = pairing_code.trim().to_uppercase();
    if code.is_empty() {
        return Err(CommandError::new("VALIDATION", "Kode pairing wajib diisi."));
    }

    let db_handle = db.inner().clone();
    let (base_url, database) = blocking(move || Ok(stored_connection(&db_handle))).await?;
    let session = ApiClient::for_database(base_url, database.as_deref())
        .pair(&code)
        .await?;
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
    let client = api_client(db.inner());
    sync::load_config(&client, db.inner(), &session.device_token).await
}

#[tauri::command]
pub async fn heartbeat(db: State<'_, Db>) -> Result<(), CommandError> {
    let session = require_session()?;
    api_client(db.inner())
        .heartbeat(&session.device_token)
        .await
}

#[tauri::command]
pub async fn sync_catalog(db: State<'_, Db>) -> Result<CatalogSyncResult, CommandError> {
    let session = require_session()?;
    let client = api_client(db.inner());
    sync::sync_catalog(&client, db.inner(), &session.device_token).await
}

#[tauri::command]
pub async fn list_products(db: State<'_, Db>) -> Result<Vec<Product>, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.list_products()).await
}

#[tauri::command]
pub async fn list_customers(db: State<'_, Db>) -> Result<Vec<Customer>, CommandError> {
    let session = require_session()?;
    let client = api_client(db.inner());
    let result = sync::sync_customers(&client, db.inner(), &session.device_token).await;
    if let Err(err) = result {
        if matches!(err.code.as_str(), "UNAUTHORIZED" | "FORBIDDEN") {
            return Err(err);
        }
    }
    let db_handle = db.inner().clone();
    blocking(move || sync::load_customers(&db_handle)).await
}

#[tauri::command]
pub async fn create_customer(
    name: String,
    phone: Option<String>,
    email: Option<String>,
    db: State<'_, Db>,
) -> Result<Customer, CommandError> {
    let session = require_session()?;
    api_client(db.inner())
        .create_customer(
            &session.device_token,
            &name,
            phone.as_deref(),
            email.as_deref(),
        )
        .await
}

#[tauri::command]
pub async fn checkout_order(
    request: CheckoutRequest,
    hold_order_id: Option<String>,
    db: State<'_, Db>,
) -> Result<LocalOrder, CommandError> {
    let session = require_session()?;
    let db_handle = db.inner().clone();
    let outlet = blocking({
        let db_handle = db_handle.clone();
        move || outlet_id(&db_handle)
    })
    .await?;
    let device = device_id(&session);
    let id = Uuid::now_v7().to_string();
    let created_at = Utc::now().format("%Y-%m-%d %H:%M:%S").to_string();
    blocking(move || {
        db_handle.create_order(
            &request,
            &id,
            &outlet,
            &device,
            &created_at,
            hold_order_id.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn hold_order(
    request: HoldOrderRequest,
    hold_order_id: Option<String>,
    db: State<'_, Db>,
) -> Result<LocalOrder, CommandError> {
    let session = require_session()?;
    let db_handle = db.inner().clone();
    let outlet = blocking({
        let db_handle = db_handle.clone();
        move || outlet_id(&db_handle)
    })
    .await?;
    let device = device_id(&session);
    let id = Uuid::now_v7().to_string();
    let created_at = Utc::now().format("%Y-%m-%d %H:%M:%S").to_string();
    blocking(move || {
        db_handle.hold_order(
            &request,
            &id,
            &outlet,
            &device,
            &created_at,
            hold_order_id.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn resume_held_order(
    order_id: String,
    db: State<'_, Db>,
) -> Result<HeldOrder, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.get_held_order(&order_id)).await
}

#[tauri::command]
pub async fn discard_held_order(order_id: String, db: State<'_, Db>) -> Result<(), CommandError> {
    let db = db.inner().clone();
    blocking(move || db.discard_held_order(&order_id)).await
}

#[tauri::command]
pub async fn sync_pending_orders(db: State<'_, Db>) -> Result<SyncSummary, CommandError> {
    let session = require_session()?;
    let client = api_client(db.inner());
    sync::sync_pending_orders(&client, db.inner(), &session.device_token).await
}

#[tauri::command]
pub async fn get_order_status(
    order_id: String,
    db: State<'_, Db>,
) -> Result<Option<String>, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.order_status(&order_id)).await
}

#[tauri::command]
pub async fn pending_order_count(db: State<'_, Db>) -> Result<i64, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.pending_order_count()).await
}

#[tauri::command]
pub async fn list_orders(db: State<'_, Db>) -> Result<Vec<OrderSummary>, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.list_orders()).await
}

#[tauri::command]
pub async fn get_order_detail(
    order_id: String,
    db: State<'_, Db>,
) -> Result<OrderDetail, CommandError> {
    let db = db.inner().clone();
    blocking(move || db.get_order_detail(&order_id)).await
}

#[tauri::command]
pub async fn retry_order(order_id: String, db: State<'_, Db>) -> Result<(), CommandError> {
    let db = db.inner().clone();
    blocking(move || db.retry_order(&order_id)).await
}

#[tauri::command]
pub async fn void_order(order_id: String, db: State<'_, Db>) -> Result<(), CommandError> {
    let db = db.inner().clone();
    blocking(move || db.void_order(&order_id)).await
}

#[tauri::command]
pub async fn request_refund(
    order_id: String,
    reason: Option<String>,
    line_ids: Option<Vec<i64>>,
    db: State<'_, Db>,
) -> Result<crate::models::LocalReturn, CommandError> {
    let db_handle = db.inner().clone();
    let id = Uuid::now_v7().to_string();
    let created_at = Utc::now().format("%Y-%m-%d %H:%M:%S").to_string();
    blocking(move || {
        db_handle.create_return(
            &id,
            &order_id,
            reason.as_deref().unwrap_or("").trim(),
            line_ids.as_deref().unwrap_or(&[]),
            &created_at,
        )
    })
    .await
}

#[tauri::command]
pub async fn sync_pending_returns(db: State<'_, Db>) -> Result<SyncSummary, CommandError> {
    let session = require_session()?;
    let client = api_client(db.inner());
    sync::sync_pending_returns(&client, db.inner(), &session.device_token).await
}

#[tauri::command]
pub async fn retry_return(return_id: String, db: State<'_, Db>) -> Result<(), CommandError> {
    let db = db.inner().clone();
    blocking(move || db.retry_return(&return_id)).await
}

pub(crate) fn backups_dir(app: &AppHandle) -> Result<PathBuf, CommandError> {
    if let Some(dir) = std::env::var_os("TITIKPOS_DATA_DIR") {
        return Ok(PathBuf::from(dir).join("backups"));
    }
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("backups"))
        .map_err(|err| CommandError::new("BACKUP", err.to_string()))
}

fn default_customer_display() -> CustomerDisplayPayload {
    CustomerDisplayPayload {
        lines: Vec::new(),
        item_count: 0,
        subtotal: 0,
        discount: 0,
        tax: 0,
        total: 0,
        payments: Vec::new(),
        change: 0,
        state: "draft".to_string(),
        note: String::new(),
        outlet: "TitikPOS".to_string(),
        cashier: "-".to_string(),
    }
}

#[tauri::command]
pub async fn get_customer_display_state(
    db: State<'_, Db>,
) -> Result<CustomerDisplayPayload, CommandError> {
    let db_handle = db.inner().clone();
    blocking(move || {
        Ok(db_handle
            .get_meta("customer_display_state")
            .ok()
            .flatten()
            .and_then(|raw| serde_json::from_str::<CustomerDisplayPayload>(&raw).ok())
            .unwrap_or_else(default_customer_display))
    })
    .await
}

#[tauri::command]
pub async fn set_customer_display_state(
    payload: CustomerDisplayPayload,
    db: State<'_, Db>,
) -> Result<(), CommandError> {
    let raw = serde_json::to_string(&payload).unwrap_or_default();
    let db_handle = db.inner().clone();
    blocking(move || db_handle.set_meta("customer_display_state", &raw)).await
}

#[tauri::command]
pub async fn open_customer_display(app: AppHandle) -> Result<(), CommandError> {
    if let Some(window) = app.get_webview_window("customer") {
        window
            .set_focus()
            .map_err(|err| CommandError::new("WINDOW", err.to_string()))?;
        return Ok(());
    }
    WebviewWindowBuilder::new(
        &app,
        "customer",
        WebviewUrl::App("index.html?customer=1".into()),
    )
    .title("TitikPOS Customer Display")
    .inner_size(900.0, 700.0)
    .build()
    .map_err(|err| CommandError::new("WINDOW", err.to_string()))?;
    Ok(())
}

#[tauri::command]
pub async fn close_customer_display(app: AppHandle) -> Result<(), CommandError> {
    if let Some(window) = app.get_webview_window("customer") {
        window
            .close()
            .map_err(|err| CommandError::new("WINDOW", err.to_string()))?;
    }
    Ok(())
}

fn printer_profile(db: &Db) -> PrinterProfile {
    db.get_meta("printer_profile")
        .ok()
        .flatten()
        .and_then(|raw| serde_json::from_str::<PrinterProfile>(&raw).ok())
        .unwrap_or_default()
}

#[tauri::command]
pub async fn get_printer_profile(db: State<'_, Db>) -> Result<PrinterProfile, CommandError> {
    let db_handle = db.inner().clone();
    blocking(move || Ok(printer_profile(&db_handle))).await
}

#[tauri::command]
pub async fn set_printer_profile(
    profile: PrinterProfile,
    db: State<'_, Db>,
) -> Result<(), CommandError> {
    if profile.kind != "spool" && profile.kind != "network" {
        return Err(CommandError::new("VALIDATION", "Invalid printer kind."));
    }
    if profile.kind == "network" && profile.host.trim().is_empty() {
        return Err(CommandError::new("VALIDATION", "Printer host is required."));
    }
    let db_handle = db.inner().clone();
    blocking(move || {
        db_handle.set_meta(
            "printer_profile",
            &serde_json::to_string(&profile).unwrap_or_default(),
        )
    })
    .await
}

#[tauri::command]
pub async fn backup_database(db: State<'_, Db>, app: AppHandle) -> Result<String, CommandError> {
    let dir = backups_dir(&app)?;
    let db_handle = db.inner().clone();
    blocking(move || db_handle.backup(&dir)).await
}

#[tauri::command]
pub async fn backup_before_update(
    db: State<'_, Db>,
    app: AppHandle,
) -> Result<String, CommandError> {
    let dir = backups_dir(&app)?;
    let db_handle = db.inner().clone();
    blocking(move || db_handle.backup_auto(&dir, crate::db::MAX_AUTO_BACKUPS, None)).await
}

#[tauri::command]
pub async fn list_backups(app: AppHandle) -> Result<Vec<BackupFile>, CommandError> {
    let dir = backups_dir(&app)?;
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        if !path.is_file() || path.extension().and_then(|ext| ext.to_str()) != Some("db") {
            continue;
        }
        let metadata = entry.metadata()?;
        let created_at = metadata
            .created()
            .or_else(|_| metadata.modified())
            .map(|time| {
                chrono::DateTime::<Utc>::from(time)
                    .format("%Y-%m-%d %H:%M:%S")
                    .to_string()
            })
            .unwrap_or_default();
        files.push(BackupFile {
            name: entry.file_name().to_string_lossy().to_string(),
            path: path.to_string_lossy().to_string(),
            size: metadata.len(),
            created_at,
        });
    }
    files.sort_by(|a, b| b.created_at.cmp(&a.created_at));
    Ok(files)
}

#[tauri::command]
pub async fn restore_backup(
    name: String,
    db: State<'_, Db>,
    app: AppHandle,
) -> Result<(), CommandError> {
    let dir = backups_dir(&app)?;
    let db_handle = db.inner().clone();
    blocking(move || db_handle.request_restore(&dir, &name)).await
}

#[tauri::command]
pub async fn daily_report(date: Option<String>, db: State<'_, Db>) -> Result<Value, CommandError> {
    let date = date.unwrap_or_else(|| Utc::now().format("%Y-%m-%d").to_string());
    let db_handle = db.inner().clone();
    blocking(move || crate::db::Db::daily_report(&db_handle, &date)).await
}

#[tauri::command]
pub async fn export_daily_report(
    date: String,
    app: AppHandle,
    db: State<'_, Db>,
) -> Result<String, CommandError> {
    let normalized = NaiveDate::parse_from_str(&date, "%Y-%m-%d")
        .map_err(|_| CommandError::new("VALIDATION", "Invalid report date."))?
        .format("%Y-%m-%d")
        .to_string();
    let db_handle = db.inner().clone();
    let report_date = normalized.clone();
    let report = blocking(move || db_handle.daily_report(&report_date)).await?;
    let csv = crate::report_export::daily_report_csv(&report);
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    std::fs::create_dir_all(&dir).map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    let path = dir.join(format!("titikpos-report-{normalized}.csv"));
    std::fs::write(&path, csv).map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn export_diagnostics(app: AppHandle, db: State<'_, Db>) -> Result<String, CommandError> {
    let db_handle = db.inner().clone();
    let local_db = blocking(move || db_handle.diagnostics()).await?;
    let profile = printer_profile(db.inner());
    let paired = secrets::load().ok().flatten().is_some();
    let generated_at = Utc::now();
    let report = serde_json::json!({
        "generated_at": generated_at.format("%Y-%m-%d %H:%M:%S UTC").to_string(),
        "app_version": env!("CARGO_PKG_VERSION"),
        "platform": format!("{}-{}", std::env::consts::OS, std::env::consts::ARCH),
        "paired": paired,
        "printer": {
            "kind": profile.kind,
            "port": profile.port,
            "drawer_kick": profile.drawer_kick,
            "network_host_configured": !profile.host.trim().is_empty(),
        },
        "local_db": local_db,
    });
    let body = serde_json::to_string_pretty(&report)
        .map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    let dir = app
        .path()
        .download_dir()
        .or_else(|_| app.path().app_data_dir())
        .map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    std::fs::create_dir_all(&dir).map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    let path = dir.join(format!(
        "titikpos-diagnostics-{}.json",
        generated_at.format("%Y%m%d-%H%M%S")
    ));
    std::fs::write(&path, body).map_err(|err| CommandError::new("EXPORT", err.to_string()))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn print_receipt(
    order_id: String,
    fiscal_copy: Option<bool>,
    db: State<'_, Db>,
    app: AppHandle,
) -> Result<String, CommandError> {
    let fiscal_copy = fiscal_copy.unwrap_or(false);
    let db_handle = db.inner().clone();
    let profile = printer_profile(&db_handle);
    let meta = db_handle
        .get_meta(sync::CONFIG_KEY)
        .unwrap_or_default()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .unwrap_or_default();
    let outlet = meta["outlet"]["name"].as_str().unwrap_or("TitikPOS");
    let cashier = meta["user"]["name"].as_str().unwrap_or("Cashier");
    let detail = blocking(move || db_handle.get_order_detail(&order_id)).await?;
    if fiscal_copy && detail.server_reference.is_none() {
        return Err(CommandError::new(
            "NOT_SYNCED",
            "Fiscal copy is available only after the order is synced to Odoo.",
        ));
    }
    let bytes = escpos::build_receipt(&ReceiptData {
        order: &detail.order,
        lines: &detail.lines,
        payments: &detail.payments,
        server_name: detail.server_name.as_deref(),
        server_reference: detail.server_reference.as_deref(),
        outlet,
        cashier,
        drawer_kick: profile.drawer_kick && !fiscal_copy,
        fiscal_copy,
    });
    if profile.kind == "network" {
        let address = format!("{}:{}", profile.host, profile.port);
        let socket = address
            .to_socket_addrs()
            .map_err(|err| CommandError::new("PRINT", err.to_string()))?
            .next()
            .ok_or_else(|| CommandError::new("PRINT", "Printer host could not be resolved."))?;
        let mut stream = TcpStream::connect_timeout(&socket, Duration::from_secs(2))
            .map_err(|err| CommandError::new("PRINT", err.to_string()))?;
        stream
            .write_all(&bytes)
            .map_err(|err| CommandError::new("PRINT", err.to_string()))?;
        return Ok(format!("tcp://{}", address));
    }
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|err| CommandError::new("PRINT", err.to_string()))?
        .join("receipts");
    std::fs::create_dir_all(&dir).map_err(|err| CommandError::new("PRINT", err.to_string()))?;
    let safe_name: String = detail
        .order
        .provisional_number
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
                ch
            } else {
                '_'
            }
        })
        .collect();
    let suffix = if fiscal_copy { "-fiscal" } else { "" };
    let path = dir.join(format!("{safe_name}{suffix}.bin"));
    std::fs::write(&path, bytes).map_err(|err| CommandError::new("PRINT", err.to_string()))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
pub async fn shift_status(db: State<'_, Db>) -> Result<ShiftStatusResponse, CommandError> {
    let session = require_session()?;
    api_client(db.inner())
        .shift_status(&session.device_token)
        .await
}

#[tauri::command]
pub async fn shift_history(
    limit: Option<u32>,
    db: State<'_, Db>,
) -> Result<ShiftHistoryResponse, CommandError> {
    let session = require_session()?;
    api_client(db.inner())
        .shift_history(&session.device_token, limit.unwrap_or(20))
        .await
}

#[tauri::command]
pub async fn open_shift(
    opening_balance: i64,
    notes: Option<String>,
    db: State<'_, Db>,
) -> Result<Value, CommandError> {
    let session = require_session()?;
    let session_uuid = Uuid::now_v7().to_string();
    api_client(db.inner())
        .open_shift(
            &session.device_token,
            opening_balance,
            notes.as_deref(),
            &session_uuid,
        )
        .await
}

#[tauri::command]
pub async fn cash_in_out(
    movement_type: String,
    amount: i64,
    reason: Option<String>,
    db: State<'_, Db>,
) -> Result<Value, CommandError> {
    let session = require_session()?;
    api_client(db.inner())
        .cash_in_out(
            &session.device_token,
            &movement_type,
            amount,
            reason.as_deref(),
        )
        .await
}

#[tauri::command]
pub async fn close_shift(
    counted_cash: i64,
    payment_methods: Option<Vec<crate::models::ShiftClosingCount>>,
    db: State<'_, Db>,
) -> Result<Value, CommandError> {
    let session = require_session()?;
    let session_uuid = Uuid::now_v7().to_string();
    let payment_methods = payment_methods.unwrap_or_default();
    api_client(db.inner())
        .close_shift(
            &session.device_token,
            counted_cash,
            &payment_methods,
            &session_uuid,
        )
        .await
}
