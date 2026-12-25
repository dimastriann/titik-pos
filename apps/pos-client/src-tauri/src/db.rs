use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::Utc;

use rusqlite::{params, Connection, OptionalExtension};
use serde_json::{json, Value};

use crate::error::CommandError;
use crate::models::{
    CheckoutRequest, HeldLine, HeldOrder, HoldOrderRequest, LocalOrder, LocalReturn, OrderDetail,
    OrderLineDetail, OrderPaymentDetail, OrderSummary, PendingOrder, PendingReturn, Product,
};

pub const MAX_AUTO_BACKUPS: usize = 7;
const AUTO_BACKUP_PREFIX: &str = "titikpos-auto-";

fn prune_auto_backups(dir: &Path, keep: usize, protected: Option<&str>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut names: Vec<String> = entries
        .flatten()
        .filter_map(|entry| entry.file_name().into_string().ok())
        .filter(|name| name.starts_with(AUTO_BACKUP_PREFIX) && name.ends_with(".db"))
        .collect();
    names.sort_by(|a, b| b.cmp(a));
    let mut kept = 0;
    for name in names {
        if protected == Some(name.as_str()) {
            continue;
        }
        if kept < keep {
            kept += 1;
            continue;
        }
        let _ = std::fs::remove_file(dir.join(name));
    }
}

const SCHEMA: &str = r#"
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    default_code TEXT NOT NULL DEFAULT '',
    barcode TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL,
    currency TEXT NOT NULL,
    tax_ids TEXT NOT NULL DEFAULT '[]',
    taxes TEXT NOT NULL DEFAULT '[]',
    category_ids TEXT NOT NULL DEFAULT '[]',
    category_names TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    available_in_pos INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    image TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    provisional_number TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL,
    subtotal INTEGER NOT NULL,
    discount INTEGER NOT NULL DEFAULT 0,
    tax INTEGER NOT NULL,
    total INTEGER NOT NULL,
    tendered INTEGER NOT NULL,
    change INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    server_order_id INTEGER,
    server_name TEXT,
    server_reference TEXT,
    sync_error TEXT,
    sync_error_code TEXT,
    cart_snapshot TEXT,
    note TEXT NOT NULL DEFAULT '',
    customer_id INTEGER,
    order_discount REAL NOT NULL DEFAULT 0,
    order_discount_type TEXT NOT NULL DEFAULT 'percent',
    order_discount_reason TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS order_lines (
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    qty REAL NOT NULL,
    unit_price INTEGER NOT NULL,
    tax_ids TEXT NOT NULL DEFAULT '[]',
    discount REAL NOT NULL DEFAULT 0,
    subtotal INTEGER NOT NULL,
    tax INTEGER NOT NULL,
    total INTEGER NOT NULL,
    server_line_id INTEGER
);
CREATE TABLE IF NOT EXISTS order_payments (
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    payment_method_id INTEGER NOT NULL,
    method TEXT NOT NULL,
    amount INTEGER NOT NULL,
    reference TEXT
);
CREATE TABLE IF NOT EXISTS outbox (
    order_id TEXT PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
    payload TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT
);
CREATE TABLE IF NOT EXISTS returns (
    id TEXT PRIMARY KEY,
    order_id TEXT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    reason TEXT NOT NULL DEFAULT '',
    line_ids TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_at TEXT NOT NULL,
    server_order_id INTEGER,
    server_name TEXT,
    server_reference TEXT
);
"#;

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
    path: PathBuf,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self, CommandError> {
        let marker = PathBuf::from(format!("{}.restore_pending", path.to_string_lossy()));
        if marker.exists() {
            let backup = std::fs::read_to_string(&marker)?;
            let backup_path = PathBuf::from(backup.trim());
            if backup_path.exists() {
                std::fs::copy(&backup_path, path)?;
                for suffix in ["-wal", "-shm"] {
                    let side = PathBuf::from(format!("{}{}", path.to_string_lossy(), suffix));
                    if side.exists() {
                        std::fs::remove_file(side)?;
                    }
                }
            }
            std::fs::remove_file(&marker)?;
        }
        let conn = Connection::open(path)?;
        conn.execute_batch(SCHEMA)?;
        let has_taxes: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('products') WHERE name = 'taxes'",
            [],
            |row| row.get(0),
        )?;
        if has_taxes == 0 {
            conn.execute(
                "ALTER TABLE products ADD COLUMN taxes TEXT NOT NULL DEFAULT '[]'",
                [],
            )?;
            conn.execute("DELETE FROM app_meta WHERE key = 'products_cursor'", [])?;
        }
        let has_server_reference: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'server_reference'",
            [],
            |row| row.get(0),
        )?;
        if has_server_reference == 0 {
            conn.execute("ALTER TABLE orders ADD COLUMN server_reference TEXT", [])?;
        }
        let has_cart_snapshot: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'cart_snapshot'",
            [],
            |row| row.get(0),
        )?;
        if has_cart_snapshot == 0 {
            conn.execute("ALTER TABLE orders ADD COLUMN cart_snapshot TEXT", [])?;
        }
        let has_sync_error_code: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'sync_error_code'",
            [],
            |row| row.get(0),
        )?;
        if has_sync_error_code == 0 {
            conn.execute("ALTER TABLE orders ADD COLUMN sync_error_code TEXT", [])?;
        }
        let has_order_discount: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'discount'",
            [],
            |row| row.get(0),
        )?;
        if has_order_discount == 0 {
            conn.execute(
                "ALTER TABLE orders ADD COLUMN discount INTEGER NOT NULL DEFAULT 0",
                [],
            )?;
        }
        let has_line_discount: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('order_lines') WHERE name = 'discount'",
            [],
            |row| row.get(0),
        )?;
        if has_line_discount == 0 {
            conn.execute(
                "ALTER TABLE order_lines ADD COLUMN discount REAL NOT NULL DEFAULT 0",
                [],
            )?;
        }
        let has_note: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'note'",
            [],
            |row| row.get(0),
        )?;
        if has_note == 0 {
            conn.execute(
                "ALTER TABLE orders ADD COLUMN note TEXT NOT NULL DEFAULT ''",
                [],
            )?;
        }
        let has_server_line_id: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('order_lines') WHERE name = 'server_line_id'",
            [],
            |row| row.get(0),
        )?;
        if has_server_line_id == 0 {
            conn.execute(
                "ALTER TABLE order_lines ADD COLUMN server_line_id INTEGER",
                [],
            )?;
        }
        let has_return_line_ids: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('returns') WHERE name = 'line_ids'",
            [],
            |row| row.get(0),
        )?;
        if has_return_line_ids == 0 {
            conn.execute(
                "ALTER TABLE returns ADD COLUMN line_ids TEXT NOT NULL DEFAULT '[]'",
                [],
            )?;
        }
        let has_category_names: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('products') WHERE name = 'category_names'",
            [],
            |row| row.get(0),
        )?;
        if has_category_names == 0 {
            conn.execute(
                "ALTER TABLE products ADD COLUMN category_names TEXT NOT NULL DEFAULT '[]'",
                [],
            )?;
        }
        let has_product_image: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('products') WHERE name = 'image'",
            [],
            |row| row.get(0),
        )?;
        if has_product_image == 0 {
            conn.execute(
                "ALTER TABLE products ADD COLUMN image TEXT NOT NULL DEFAULT ''",
                [],
            )?;
            conn.execute("DELETE FROM app_meta WHERE key = 'products_cursor'", [])?;
        }
        let has_order_customer: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'customer_id'",
            [],
            |row| row.get(0),
        )?;
        if has_order_customer == 0 {
            conn.execute("ALTER TABLE orders ADD COLUMN customer_id INTEGER", [])?;
        }
        let has_order_discount_percent: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'order_discount'",
            [],
            |row| row.get(0),
        )?;
        if has_order_discount_percent == 0 {
            conn.execute(
                "ALTER TABLE orders ADD COLUMN order_discount REAL NOT NULL DEFAULT 0",
                [],
            )?;
        }
        let has_order_discount_type: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'order_discount_type'",
            [],
            |row| row.get(0),
        )?;
        if has_order_discount_type == 0 {
            conn.execute(
                "ALTER TABLE orders ADD COLUMN order_discount_type TEXT NOT NULL DEFAULT 'percent'",
                [],
            )?;
        }
        let has_order_discount_reason: i64 = conn.query_row(
            "SELECT COUNT(*) FROM pragma_table_info('orders') WHERE name = 'order_discount_reason'",
            [],
            |row| row.get(0),
        )?;
        if has_order_discount_reason == 0 {
            conn.execute(
                "ALTER TABLE orders ADD COLUMN order_discount_reason TEXT NOT NULL DEFAULT ''",
                [],
            )?;
        }
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
            path: path.to_path_buf(),
        })
    }

    fn write_backup(&self, dir: &Path, prefix: &str) -> Result<String, CommandError> {
        std::fs::create_dir_all(dir)?;
        let stamp = Utc::now().format("%Y%m%d-%H%M%S%3f");
        let mut path = dir.join(format!("{prefix}{stamp}.db"));
        let mut attempt = 2;
        while path.exists() {
            path = dir.join(format!("{prefix}{stamp}-{attempt}.db"));
            attempt += 1;
        }
        let conn = self.lock()?;
        conn.execute("VACUUM INTO ?1", [path.to_string_lossy().to_string()])?;
        Ok(path.to_string_lossy().to_string())
    }

    pub fn backup(&self, dir: &Path) -> Result<String, CommandError> {
        self.write_backup(dir, "titikpos-")
    }

    pub fn backup_auto(
        &self,
        dir: &Path,
        keep: usize,
        protected: Option<&str>,
    ) -> Result<String, CommandError> {
        let path = self.write_backup(dir, AUTO_BACKUP_PREFIX)?;
        prune_auto_backups(dir, keep, protected);
        Ok(path)
    }

    pub fn maybe_daily_backup(&self, dir: &Path) -> Result<Option<String>, CommandError> {
        let today = Utc::now().format("%Y%m%d").to_string();
        let daily_prefix = format!("{AUTO_BACKUP_PREFIX}{today}-");
        let has_today = std::fs::read_dir(dir)
            .ok()
            .into_iter()
            .flatten()
            .flatten()
            .filter_map(|entry| entry.file_name().into_string().ok())
            .any(|name| name.starts_with(&daily_prefix) && name.ends_with(".db"));
        if has_today {
            return Ok(None);
        }
        self.backup_auto(dir, MAX_AUTO_BACKUPS, None).map(Some)
    }

    pub fn request_restore(&self, dir: &Path, name: &str) -> Result<(), CommandError> {
        if name.is_empty() || name.contains('/') || name.contains('\\') || !name.ends_with(".db") {
            return Err(CommandError::new("VALIDATION", "Invalid backup name."));
        }
        let backup = dir.join(name);
        if !backup.exists() {
            return Err(CommandError::new("NOT_FOUND", "Backup not found."));
        }
        self.backup_auto(dir, MAX_AUTO_BACKUPS, Some(name))?;
        let marker = PathBuf::from(format!("{}.restore_pending", self.path.to_string_lossy()));
        std::fs::write(marker, backup.to_string_lossy().to_string())?;
        Ok(())
    }

    pub fn upsert_products(&self, products: &[Product]) -> Result<usize, CommandError> {
        if products.is_empty() {
            return Ok(0);
        }

        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        {
            let mut stmt = tx.prepare(
                "INSERT INTO products (
                    id, name, default_code, barcode, price, currency,
                    tax_ids, taxes, category_ids, category_names, active, available_in_pos, updated_at, image
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    default_code = excluded.default_code,
                    barcode = excluded.barcode,
                    price = excluded.price,
                    currency = excluded.currency,
                    tax_ids = excluded.tax_ids,
                    taxes = excluded.taxes,
                    category_ids = excluded.category_ids,
                    category_names = excluded.category_names,
                    active = excluded.active,
                    available_in_pos = excluded.available_in_pos,
                    updated_at = excluded.updated_at,
                    image = excluded.image",
            )?;

            for product in products {
                let tax_ids = serde_json::to_string(&product.tax_ids)?;
                let taxes = serde_json::to_string(&product.taxes)?;
                let category_ids = serde_json::to_string(&product.category_ids)?;
                let category_names = serde_json::to_string(&product.category_names)?;
                stmt.execute(params![
                    product.id,
                    product.name,
                    product.default_code,
                    product.barcode,
                    product.price,
                    product.currency,
                    tax_ids,
                    taxes,
                    category_ids,
                    category_names,
                    if product.active { 1 } else { 0 },
                    if product.available_in_pos { 1 } else { 0 },
                    product.updated_at,
                    product.image,
                ])?;
            }
        }
        tx.commit()?;
        Ok(products.len())
    }

    pub fn list_products(&self) -> Result<Vec<Product>, CommandError> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, default_code, barcode, price, currency,
                    tax_ids, taxes, category_ids, category_names, active, available_in_pos,
                    updated_at, image
             FROM products
             WHERE active = 1 AND available_in_pos = 1
             ORDER BY name COLLATE NOCASE",
        )?;

        let rows = stmt.query_map([], |row| {
            let tax_ids: String = row.get(6)?;
            let taxes: String = row.get(7)?;
            let category_ids: String = row.get(8)?;
            let category_names: String = row.get(9)?;
            Ok(Product {
                id: row.get(0)?,
                name: row.get(1)?,
                default_code: row.get(2)?,
                barcode: row.get(3)?,
                price: row.get(4)?,
                currency: row.get(5)?,
                tax_ids: serde_json::from_str(&tax_ids).unwrap_or_default(),
                taxes: serde_json::from_str(&taxes).unwrap_or_default(),
                category_ids: serde_json::from_str(&category_ids).unwrap_or_default(),
                category_names: serde_json::from_str(&category_names).unwrap_or_default(),
                active: row.get::<_, i64>(10)? != 0,
                available_in_pos: row.get::<_, i64>(11)? != 0,
                updated_at: row.get(12)?,
                image: row.get(13)?,
            })
        })?;

        let mut products = Vec::new();
        for product in rows {
            products.push(product?);
        }
        Ok(products)
    }

    pub fn get_meta(&self, key: &str) -> Result<Option<String>, CommandError> {
        let conn = self.lock()?;
        conn.query_row("SELECT value FROM app_meta WHERE key = ?1", [key], |row| {
            row.get(0)
        })
        .optional()
        .map_err(CommandError::from)
    }

    pub fn set_meta(&self, key: &str, value: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO app_meta (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )?;
        Ok(())
    }

    pub fn clear_meta(&self, key: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM app_meta WHERE key = ?1", [key])?;
        Ok(())
    }

    pub fn count_products(&self) -> Result<i64, CommandError> {
        let conn = self.lock()?;
        conn.query_row(
            "SELECT COUNT(*) FROM products WHERE active = 1 AND available_in_pos = 1",
            [],
            |row| row.get(0),
        )
        .map_err(CommandError::from)
    }

    pub fn daily_report(&self, date: &str) -> Result<serde_json::Value, CommandError> {
        let conn = self.lock()?;
        let (order_count, sales, discount, tax, total): (i64, i64, i64, i64, i64) = conn
            .query_row(
                "SELECT COUNT(*), COALESCE(SUM(subtotal), 0), COALESCE(SUM(discount), 0),
                    COALESCE(SUM(tax), 0), COALESCE(SUM(total), 0)
             FROM orders
             WHERE substr(created_at, 1, 10) = ?1 AND status NOT IN ('held', 'void')",
                [date],
                |row| {
                    Ok((
                        row.get(0)?,
                        row.get(1)?,
                        row.get(2)?,
                        row.get(3)?,
                        row.get(4)?,
                    ))
                },
            )?;

        let mut payment_stmt = conn.prepare(
            "SELECT p.method, COALESCE(SUM(p.amount), 0), COUNT(*)
             FROM order_payments p
             JOIN orders o ON o.id = p.order_id
             WHERE substr(o.created_at, 1, 10) = ?1 AND o.status NOT IN ('held', 'void')
             GROUP BY p.method
             ORDER BY p.method",
        )?;
        let payments = payment_stmt
            .query_map([date], |row| {
                Ok(json!({
                    "method": row.get::<_, String>(0)?,
                    "amount": row.get::<_, i64>(1)?,
                    "count": row.get::<_, i64>(2)?,
                }))
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut product_stmt = conn.prepare(
            "SELECT l.name, COALESCE(SUM(l.qty), 0), COALESCE(SUM(l.total), 0)
             FROM order_lines l
             JOIN orders o ON o.id = l.order_id
             WHERE substr(o.created_at, 1, 10) = ?1 AND o.status NOT IN ('held', 'void')
             GROUP BY l.product_id, l.name
             ORDER BY SUM(l.total) DESC
             LIMIT 10",
        )?;
        let products = product_stmt
            .query_map([date], |row| {
                Ok(json!({
                    "name": row.get::<_, String>(0)?,
                    "qty": row.get::<_, f64>(1)?,
                    "total": row.get::<_, i64>(2)?,
                }))
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let (void_count, void_total): (i64, i64) = conn.query_row(
            "SELECT COUNT(*), COALESCE(SUM(total), 0) FROM orders
             WHERE substr(created_at, 1, 10) = ?1 AND status = 'void'",
            [date],
            |row| Ok((row.get(0)?, row.get(1)?)),
        )?;
        let status_count = |status: &str| -> Result<i64, CommandError> {
            Ok(conn.query_row(
                "SELECT COUNT(*) FROM orders
                 WHERE substr(created_at, 1, 10) = ?1 AND status = ?2",
                params![date, status],
                |row| row.get(0),
            )?)
        };
        let needs_review_count = status_count("needs_review")?;
        let pending_count = status_count("pending")?;
        let synced_count = status_count("synced")?;
        let refund_count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM returns
             WHERE substr(created_at, 1, 10) = ?1 AND status != 'rejected'",
            [date],
            |row| row.get(0),
        )?;

        Ok(json!({
            "date": date,
            "order_count": order_count,
            "sales": sales,
            "discount": discount,
            "tax": tax,
            "total": total,
            "payments": payments,
            "products": products,
            "refund_count": refund_count,
            "void_count": void_count,
            "void_total": void_total,
            "needs_review_count": needs_review_count,
            "pending_count": pending_count,
            "synced_count": synced_count,
        }))
    }

    pub fn diagnostics(&self) -> Result<Value, CommandError> {
        let conn = self.lock()?;
        let grouped = |sql: &str| -> Result<Value, CommandError> {
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt.query_map([], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
            })?;
            let mut counts = serde_json::Map::new();
            for row in rows {
                let (key, count) = row?;
                counts.insert(key, json!(count));
            }
            Ok(Value::Object(counts))
        };
        let products: i64 =
            conn.query_row("SELECT COUNT(*) FROM products", [], |row| row.get(0))?;
        let outbox: i64 = conn.query_row("SELECT COUNT(*) FROM outbox", [], |row| row.get(0))?;
        let customers_cached = conn
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'customers'",
                [],
                |row| row.get::<_, String>(0),
            )
            .ok()
            .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
            .and_then(|value| value.as_array().map(Vec::len))
            .unwrap_or(0);
        let database_configured = conn
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'odoo_database'",
                [],
                |row| row.get::<_, String>(0),
            )
            .ok()
            .is_some_and(|value| !value.trim().is_empty());
        let database_bytes = std::fs::metadata(&self.path)
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        let restore_pending =
            PathBuf::from(format!("{}.restore_pending", self.path.to_string_lossy())).exists();

        Ok(json!({
            "products": products,
            "customers_cached": customers_cached,
            "orders_by_status": grouped("SELECT status, COUNT(*) FROM orders GROUP BY status")?,
            "returns_by_status": grouped("SELECT status, COUNT(*) FROM returns GROUP BY status")?,
            "sync_error_codes": grouped(
                "SELECT sync_error_code, COUNT(*) FROM orders
                 WHERE status = 'needs_review' AND sync_error_code IS NOT NULL
                 GROUP BY sync_error_code"
            )?,
            "outbox_pending": outbox,
            "database_configured": database_configured,
            "database_bytes": database_bytes,
            "restore_pending": restore_pending,
        }))
    }

    pub fn has_missing_tax_details(&self) -> Result<bool, CommandError> {
        let conn = self.lock()?;
        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM products
             WHERE active = 1 AND available_in_pos = 1
               AND tax_ids != '[]' AND taxes = '[]'",
            [],
            |row| row.get(0),
        )?;
        Ok(count > 0)
    }

    pub fn create_order(
        &self,
        request: &CheckoutRequest,
        id: &str,
        outlet: &str,
        device: &str,
        created_at: &str,
        hold_order_id: Option<&str>,
    ) -> Result<LocalOrder, CommandError> {
        if request.lines.is_empty() {
            return Err(CommandError::new(
                "VALIDATION",
                "Order needs at least one line.",
            ));
        }
        if request.payments.is_empty() {
            return Err(CommandError::new(
                "VALIDATION",
                "Order needs at least one payment.",
            ));
        }
        if request.tendered < request.total {
            return Err(CommandError::new(
                "VALIDATION",
                "Tendered amount is less than the order total.",
            ));
        }

        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        let sequence: i64 = tx
            .query_row(
                "SELECT value FROM app_meta WHERE key = 'receipt_seq'",
                [],
                |row| row.get::<_, String>(0),
            )
            .optional()?
            .and_then(|value| value.parse().ok())
            .unwrap_or(0)
            + 1;
        tx.execute(
            "INSERT INTO app_meta (key, value) VALUES ('receipt_seq', ?1)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            [sequence.to_string()],
        )?;

        let date = created_at.get(0..10).unwrap_or("").replace('-', "");
        let provisional_number = format!("PRV-{outlet}-{device}-{date}-{sequence:04}");
        let change = request.tendered - request.total;

        tx.execute(
            "INSERT INTO orders (
                id, provisional_number, status, subtotal, discount, tax, total,
                tendered, change, created_at, note, customer_id
            ) VALUES (?1, ?2, 'pending', ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                id,
                provisional_number,
                request.subtotal,
                request.discount,
                request.tax,
                request.total,
                request.tendered,
                change,
                created_at,
                request.note,
                request.customer_id,
            ],
        )?;
        {
            let mut line_stmt = tx.prepare(
                "INSERT INTO order_lines (
                    order_id, product_id, name, qty, unit_price,
                    tax_ids, discount, subtotal, tax, total
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            )?;
            for line in &request.lines {
                line_stmt.execute(params![
                    id,
                    line.product_id,
                    line.name,
                    line.qty,
                    line.unit_price,
                    serde_json::to_string(&line.tax_ids)?,
                    line.discount,
                    line.subtotal,
                    line.tax,
                    line.total,
                ])?;
            }
        }
        {
            let mut payment_stmt = tx.prepare(
                "INSERT INTO order_payments (
                    order_id, payment_method_id, method, amount, reference
                ) VALUES (?1, ?2, ?3, ?4, ?5)",
            )?;
            for payment in &request.payments {
                payment_stmt.execute(params![
                    id,
                    payment.payment_method_id,
                    payment.method,
                    payment.amount,
                    payment.reference,
                ])?;
            }
        }

        let payload = json!({
            "id": id,
            "customer_id": request.customer_id,
            "lines": request.lines.iter().map(|line| json!({
                "product_id": line.product_id,
                "qty": line.qty,
                "unit_price": line.unit_price,
                "tax_ids": line.tax_ids,
                "discount": line.discount,
            })).collect::<Vec<_>>(),
            "payments": request.payments.iter().map(|payment| json!({
                "payment_method_id": payment.payment_method_id,
                "method": payment.method,
                "amount": payment.amount,
                "reference": payment.reference,
            })).collect::<Vec<_>>(),
            "totals": {
                "subtotal": request.subtotal,
                "discount": request.discount,
                "tax": request.tax,
                "total": request.total,
            },
            "note": request.note,
            "order_discount": request.order_discount.as_ref().map(|discount| json!({
                "type": discount.r#type,
                "value": discount.value,
                "reason": discount.reason,
                "coupon_code": discount.coupon_code,
            })),
        });
        tx.execute(
            "INSERT INTO outbox (order_id, payload) VALUES (?1, ?2)",
            params![id, serde_json::to_string(&payload)?],
        )?;
        if let Some(hold_id) = hold_order_id {
            tx.execute(
                "DELETE FROM orders WHERE id = ?1 AND status = 'held'",
                [hold_id],
            )?;
        }
        tx.commit()?;

        Ok(LocalOrder {
            id: id.to_string(),
            provisional_number,
            status: "pending".to_string(),
            subtotal: request.subtotal,
            discount: request.discount,
            tax: request.tax,
            total: request.total,
            tendered: request.tendered,
            change,
            created_at: created_at.to_string(),
            note: request.note.clone(),
        })
    }

    pub fn hold_order(
        &self,
        request: &HoldOrderRequest,
        id: &str,
        outlet: &str,
        device: &str,
        created_at: &str,
        hold_order_id: Option<&str>,
    ) -> Result<LocalOrder, CommandError> {
        if request.lines.is_empty() {
            return Err(CommandError::new(
                "VALIDATION",
                "Order needs at least one line.",
            ));
        }

        let cart_snapshot = serde_json::to_string(&request.lines)?;
        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        let (order_id, provisional_number, order_created_at) = if let Some(hold_id) = hold_order_id
        {
            let existing: Option<(String, String)> = tx
                .query_row(
                    "SELECT provisional_number, created_at
                         FROM orders WHERE id = ?1 AND status = 'held'",
                    [hold_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()?;
            let (provisional_number, order_created_at) =
                existing.ok_or_else(|| CommandError::new("NOT_FOUND", "Held order not found."))?;
            tx.execute(
                "UPDATE orders
                    SET subtotal = ?2, discount = ?3, tax = ?4, total = ?5,
                        cart_snapshot = ?6, note = ?7, customer_id = ?8,
                        order_discount = ?9, order_discount_type = ?10,
                        order_discount_reason = ?11,
                        tendered = 0, change = 0, sync_error = NULL
                    WHERE id = ?1 AND status = 'held'",
                params![
                    hold_id,
                    request.subtotal,
                    request.discount,
                    request.tax,
                    request.total,
                    cart_snapshot,
                    request.note,
                    request.customer_id,
                    request.order_discount,
                    request.order_discount_type,
                    request.order_discount_reason,
                ],
            )?;
            (hold_id.to_string(), provisional_number, order_created_at)
        } else {
            let sequence: i64 = tx
                .query_row(
                    "SELECT value FROM app_meta WHERE key = 'hold_seq'",
                    [],
                    |row| row.get::<_, String>(0),
                )
                .optional()?
                .and_then(|value| value.parse().ok())
                .unwrap_or(0)
                + 1;
            tx.execute(
                "INSERT INTO app_meta (key, value) VALUES ('hold_seq', ?1)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                [sequence.to_string()],
            )?;
            let date = created_at.get(0..10).unwrap_or("").replace('-', "");
            let provisional_number = format!("HLD-{outlet}-{device}-{date}-{sequence:04}");
            tx.execute(
                "INSERT INTO orders (
                        id, provisional_number, status, subtotal, discount, tax, total,
                        tendered, change, created_at, cart_snapshot, note, customer_id,
                        order_discount, order_discount_type, order_discount_reason
                    ) VALUES (?1, ?2, 'held', ?3, ?4, ?5, ?6, 0, 0, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
                params![
                    id,
                    provisional_number,
                    request.subtotal,
                    request.discount,
                    request.tax,
                    request.total,
                    created_at,
                    cart_snapshot,
                    request.note,
                    request.customer_id,
                    request.order_discount,
                    request.order_discount_type,
                    request.order_discount_reason,
                ],
            )?;
            (id.to_string(), provisional_number, created_at.to_string())
        };

        tx.execute(
            "DELETE FROM order_lines WHERE order_id = ?1",
            params![order_id],
        )?;
        {
            let mut line_stmt = tx.prepare(
                "INSERT INTO order_lines (
                    order_id, product_id, name, qty, unit_price,
                    tax_ids, discount, subtotal, tax, total
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            )?;
            for line in &request.lines {
                line_stmt.execute(params![
                    order_id,
                    line.product.id,
                    line.product.name,
                    line.qty,
                    line.product.price,
                    serde_json::to_string(&line.product.tax_ids)?,
                    line.discount,
                    line.subtotal,
                    line.tax,
                    line.total,
                ])?;
            }
        }
        tx.commit()?;

        Ok(LocalOrder {
            id: order_id,
            provisional_number,
            status: "held".to_string(),
            subtotal: request.subtotal,
            discount: request.discount,
            tax: request.tax,
            total: request.total,
            tendered: 0,
            change: 0,
            created_at: order_created_at,
            note: request.note.clone(),
        })
    }

    pub fn get_held_order(&self, id: &str) -> Result<HeldOrder, CommandError> {
        let conn = self.lock()?;
        let (
            order,
            snapshot,
            customer_id,
            order_discount,
            order_discount_type,
            order_discount_reason,
        ) = conn
            .query_row(
                "SELECT
                    id, provisional_number, status, subtotal, discount, tax, total,
                    tendered, change, created_at, cart_snapshot, note, customer_id,
                    order_discount, order_discount_type, order_discount_reason
                 FROM orders WHERE id = ?1 AND status = 'held'",
                [id],
                |row| {
                    Ok((
                        LocalOrder {
                            id: row.get(0)?,
                            provisional_number: row.get(1)?,
                            status: row.get(2)?,
                            subtotal: row.get(3)?,
                            discount: row.get(4)?,
                            tax: row.get(5)?,
                            total: row.get(6)?,
                            tendered: row.get(7)?,
                            change: row.get(8)?,
                            created_at: row.get(9)?,
                            note: row.get(11)?,
                        },
                        row.get::<_, Option<String>>(10)?,
                        row.get::<_, Option<i64>>(12)?,
                        row.get::<_, f64>(13)?,
                        row.get::<_, String>(14)?,
                        row.get::<_, String>(15)?,
                    ))
                },
            )
            .optional()?
            .ok_or_else(|| CommandError::new("NOT_FOUND", "Held order not found."))?;

        let lines = snapshot
            .ok_or_else(|| CommandError::new("INVALID_STATE", "Held cart data is missing."))?;
        let lines: Vec<HeldLine> = serde_json::from_str(&lines)
            .map_err(|_| CommandError::new("INVALID_STATE", "Held cart data is invalid."))?;
        Ok(HeldOrder {
            order,
            lines,
            customer_id,
            order_discount,
            order_discount_type,
            order_discount_reason,
        })
    }

    pub fn discard_held_order(&self, id: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        let deleted = conn.execute("DELETE FROM orders WHERE id = ?1 AND status = 'held'", [id])?;
        if deleted == 0 {
            return Err(CommandError::new("NOT_FOUND", "Held order not found."));
        }
        Ok(())
    }

    pub fn pending_orders(&self) -> Result<Vec<PendingOrder>, CommandError> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT outbox.order_id, outbox.payload
             FROM outbox
             JOIN orders ON orders.id = outbox.order_id
             WHERE orders.status = 'pending'
             ORDER BY orders.created_at",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(PendingOrder {
                id: row.get(0)?,
                payload: row.get(1)?,
            })
        })?;
        let mut orders = Vec::new();
        for order in rows {
            orders.push(order?);
        }
        Ok(orders)
    }

    pub fn create_return(
        &self,
        id: &str,
        order_id: &str,
        reason: &str,
        line_ids: &[i64],
        created_at: &str,
    ) -> Result<LocalReturn, CommandError> {
        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        let status: Option<String> = tx
            .query_row(
                "SELECT status FROM orders WHERE id = ?1",
                [order_id],
                |row| row.get(0),
            )
            .optional()?;
        match status.as_deref() {
            Some("synced") => {}
            Some(_) => {
                return Err(CommandError::new(
                    "NOT_REFUNDABLE",
                    "Only synced orders can be refunded.",
                ));
            }
            None => {
                return Err(CommandError::new("NOT_FOUND", "Order not found."));
            }
        }
        let duplicate: bool = tx
            .query_row(
                "SELECT COUNT(*) FROM returns WHERE order_id = ?1 AND status != 'rejected'",
                [order_id],
                |row| row.get::<_, i64>(0),
            )
            .map(|count| count > 0)?;
        if duplicate {
            return Err(CommandError::new(
                "DUPLICATE",
                "A refund is already queued for this order.",
            ));
        }
        if !line_ids.is_empty() {
            let mut stmt = tx.prepare(
                "SELECT server_line_id FROM order_lines
                 WHERE order_id = ?1 AND server_line_id IS NOT NULL",
            )?;
            let available: Vec<i64> = stmt
                .query_map([order_id], |row| row.get(0))?
                .collect::<Result<_, _>>()?;
            if line_ids.iter().any(|id| !available.contains(id)) {
                return Err(CommandError::new(
                    "VALIDATION",
                    "Selected order line is not available for refund.",
                ));
            }
        }
        let line_ids_json = serde_json::to_string(line_ids)?;
        tx.execute(
            "INSERT INTO returns (id, order_id, reason, line_ids, status, created_at)
             VALUES (?1, ?2, ?3, ?4, 'pending', ?5)",
            params![id, order_id, reason, line_ids_json, created_at],
        )?;
        tx.commit()?;
        Ok(LocalReturn {
            id: id.to_string(),
            order_id: order_id.to_string(),
            reason: reason.to_string(),
            status: "pending".to_string(),
            created_at: created_at.to_string(),
        })
    }

    pub fn pending_returns(&self) -> Result<Vec<PendingReturn>, CommandError> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT r.id, o.id, r.reason, r.line_ids
             FROM returns r
             JOIN orders o ON o.id = r.order_id
             WHERE r.status = 'pending'
             ORDER BY r.created_at",
        )?;
        let rows = stmt.query_map([], |row| {
            let id: String = row.get(0)?;
            let order_uuid: String = row.get(1)?;
            let reason: String = row.get(2)?;
            let line_ids: String = row.get(3)?;
            let line_ids: Vec<i64> = serde_json::from_str(&line_ids).unwrap_or_default();
            Ok(PendingReturn {
                id: id.clone(),
                payload: json!({
                    "id": id,
                    "order_uuid": order_uuid,
                    "reason": reason,
                    "line_ids": line_ids,
                })
                .to_string(),
            })
        })?;
        let mut returns = Vec::new();
        for item in rows {
            returns.push(item?);
        }
        Ok(returns)
    }

    pub fn mark_return_synced(
        &self,
        id: &str,
        server_order_id: Option<i64>,
        server_name: Option<&str>,
        server_reference: Option<&str>,
    ) -> Result<(), CommandError> {
        let conn = self.lock()?;
        conn.execute(
            "UPDATE returns
             SET status = 'synced', server_order_id = ?2, server_name = ?3,
                 server_reference = ?4, last_error = NULL
             WHERE id = ?1",
            params![id, server_order_id, server_name, server_reference],
        )?;
        Ok(())
    }

    pub fn mark_return_error(&self, id: &str, error: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        conn.execute(
            "UPDATE returns SET attempts = attempts + 1, last_error = ?2 WHERE id = ?1",
            params![id, error],
        )?;
        Ok(())
    }

    pub fn mark_return_rejected(&self, id: &str, error: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        conn.execute(
            "UPDATE returns SET status = 'needs_review', last_error = ?2 WHERE id = ?1",
            params![id, error],
        )?;
        Ok(())
    }

    pub fn retry_return(&self, id: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        let updated = conn.execute(
            "UPDATE returns SET status = 'pending', last_error = NULL
             WHERE id = ?1 AND status IN ('pending', 'needs_review')",
            [id],
        )?;
        if updated == 0 {
            return Err(CommandError::new(
                "NOT_RETRYABLE",
                "Refund cannot be retried.",
            ));
        }
        Ok(())
    }

    pub fn mark_order_synced(
        &self,
        id: &str,
        server_order_id: Option<i64>,
        server_name: Option<&str>,
        server_reference: Option<&str>,
    ) -> Result<(), CommandError> {
        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE orders
             SET status = 'synced', server_order_id = ?2, server_name = ?3,
                 server_reference = ?4, sync_error = NULL, sync_error_code = NULL
             WHERE id = ?1",
            params![id, server_order_id, server_name, server_reference],
        )?;
        tx.execute("DELETE FROM outbox WHERE order_id = ?1", [id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn mark_order_lines_synced(&self, id: &str, line_ids: &[i64]) -> Result<(), CommandError> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT rowid FROM order_lines WHERE order_id = ?1 AND server_line_id IS NULL
             ORDER BY rowid",
        )?;
        let rowids: Vec<i64> = stmt
            .query_map([id], |row| row.get(0))?
            .collect::<Result<_, _>>()?;
        for (rowid, server_line_id) in rowids.into_iter().zip(line_ids.iter().copied()) {
            conn.execute(
                "UPDATE order_lines SET server_line_id = ?2 WHERE rowid = ?1",
                params![rowid, server_line_id],
            )?;
        }
        Ok(())
    }

    pub fn mark_order_needs_review(
        &self,
        id: &str,
        error: &str,
        error_code: Option<&str>,
    ) -> Result<(), CommandError> {
        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE orders
             SET status = 'needs_review', sync_error = ?2, sync_error_code = ?3
             WHERE id = ?1",
            params![id, error, error_code],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn mark_order_sync_error(
        &self,
        id: &str,
        error: &str,
        error_code: Option<&str>,
    ) -> Result<(), CommandError> {
        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        tx.execute(
            "UPDATE orders SET sync_error = ?2, sync_error_code = ?3 WHERE id = ?1",
            params![id, error, error_code],
        )?;
        tx.execute(
            "UPDATE outbox
             SET attempts = attempts + 1, last_error = ?2
             WHERE order_id = ?1",
            params![id, error],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn pending_order_count(&self) -> Result<i64, CommandError> {
        let conn = self.lock()?;
        conn.query_row(
            "SELECT COUNT(*) FROM orders WHERE status = 'pending'",
            [],
            |row| row.get(0),
        )
        .map_err(CommandError::from)
    }

    pub fn order_status(&self, id: &str) -> Result<Option<String>, CommandError> {
        let conn = self.lock()?;
        conn.query_row("SELECT status FROM orders WHERE id = ?1", [id], |row| {
            row.get(0)
        })
        .optional()
        .map_err(CommandError::from)
    }

    pub fn list_orders(&self) -> Result<Vec<OrderSummary>, CommandError> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT
                o.id,
                o.provisional_number,
                o.status,
                o.total,
                o.created_at,
                (SELECT COUNT(*) FROM order_lines l WHERE l.order_id = o.id),
                (SELECT GROUP_CONCAT(l.name, ' · ') FROM order_lines l WHERE l.order_id = o.id),
                (SELECT p.method FROM order_payments p WHERE p.order_id = o.id LIMIT 1),
                o.server_name,
                o.server_reference,
                o.sync_error,
                o.sync_error_code,
                o.note
             FROM orders o
             ORDER BY o.created_at DESC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(OrderSummary {
                id: row.get(0)?,
                provisional_number: row.get(1)?,
                status: row.get(2)?,
                total: row.get(3)?,
                created_at: row.get(4)?,
                item_count: row.get(5)?,
                line_names: row.get::<_, Option<String>>(6)?.unwrap_or_default(),
                payment_method: row.get::<_, Option<String>>(7)?.unwrap_or_default(),
                server_name: row.get(8)?,
                server_reference: row.get(9)?,
                sync_error: row.get(10)?,
                sync_error_code: row.get(11)?,
                note: row.get(12)?,
            })
        })?;
        let mut orders = Vec::new();
        for order in rows {
            orders.push(order?);
        }
        Ok(orders)
    }

    pub fn get_order_detail(&self, id: &str) -> Result<OrderDetail, CommandError> {
        let conn = self.lock()?;
        let order = conn
            .query_row(
                "SELECT
                    id, provisional_number, status, subtotal, discount, tax, total,
                    tendered, change, created_at, server_name, sync_error,
                    server_reference, sync_error_code, note
                 FROM orders WHERE id = ?1",
                [id],
                |row| {
                    Ok((
                        LocalOrder {
                            id: row.get(0)?,
                            provisional_number: row.get(1)?,
                            status: row.get(2)?,
                            subtotal: row.get(3)?,
                            discount: row.get(4)?,
                            tax: row.get(5)?,
                            total: row.get(6)?,
                            tendered: row.get(7)?,
                            change: row.get(8)?,
                            created_at: row.get(9)?,
                            note: row.get(14)?,
                        },
                        row.get::<_, Option<String>>(10)?,
                        row.get::<_, Option<String>>(11)?,
                        row.get::<_, Option<String>>(12)?,
                        row.get::<_, Option<String>>(13)?,
                        row.get::<_, String>(14)?,
                    ))
                },
            )
            .optional()?
            .ok_or_else(|| CommandError::new("NOT_FOUND", "Order not found."))?;

        let mut line_stmt = conn.prepare(
            "SELECT product_id, name, qty, unit_price, tax_ids, discount, subtotal, tax, total,
                    server_line_id
             FROM order_lines WHERE order_id = ?1 ORDER BY rowid",
        )?;
        let line_rows = line_stmt.query_map([id], |row| {
            let tax_ids: String = row.get(4)?;
            Ok(OrderLineDetail {
                product_id: row.get(0)?,
                name: row.get(1)?,
                qty: row.get(2)?,
                unit_price: row.get(3)?,
                tax_ids: serde_json::from_str(&tax_ids).unwrap_or_default(),
                discount: row.get(5)?,
                subtotal: row.get(6)?,
                tax: row.get(7)?,
                total: row.get(8)?,
                server_line_id: row.get(9)?,
            })
        })?;
        let mut lines = Vec::new();
        for line in line_rows {
            lines.push(line?);
        }

        let mut payment_stmt = conn.prepare(
            "SELECT payment_method_id, method, amount, reference
             FROM order_payments WHERE order_id = ?1 ORDER BY rowid",
        )?;
        let payment_rows = payment_stmt.query_map([id], |row| {
            Ok(OrderPaymentDetail {
                payment_method_id: row.get(0)?,
                method: row.get(1)?,
                amount: row.get(2)?,
                reference: row.get(3)?,
            })
        })?;
        let mut payments = Vec::new();
        for payment in payment_rows {
            payments.push(payment?);
        }

        Ok(OrderDetail {
            order: order.0,
            lines,
            payments,
            server_name: order.1,
            server_reference: order.3,
            sync_error: order.2,
            sync_error_code: order.4,
            note: order.5,
        })
    }

    pub fn void_order(&self, id: &str) -> Result<(), CommandError> {
        let mut conn = self.lock()?;
        let tx = conn.transaction()?;
        let updated = tx.execute(
            "UPDATE orders
             SET status = 'void', sync_error = NULL, sync_error_code = NULL
             WHERE id = ?1 AND status IN ('held', 'pending', 'needs_review')",
            [id],
        )?;
        if updated == 0 {
            return Err(CommandError::new(
                "NOT_VOIDABLE",
                "Only unpaid or unsynced orders can be voided.",
            ));
        }
        tx.execute("DELETE FROM outbox WHERE order_id = ?1", [id])?;
        tx.commit()?;
        Ok(())
    }

    pub fn retry_order(&self, id: &str) -> Result<(), CommandError> {
        let conn = self.lock()?;
        let outbox_exists: bool = conn
            .query_row(
                "SELECT COUNT(*) FROM outbox WHERE order_id = ?1",
                [id],
                |row| row.get::<_, i64>(0),
            )
            .map(|count| count > 0)?;
        if !outbox_exists {
            return Err(CommandError::new(
                "NOT_RETRYABLE",
                "Order has no outbox payload to retry.",
            ));
        }
        let updated = conn.execute(
            "UPDATE orders SET status = 'pending', sync_error = NULL, sync_error_code = NULL
             WHERE id = ?1 AND status IN ('pending', 'needs_review')",
            [id],
        )?;
        if updated == 0 {
            return Err(CommandError::new(
                "NOT_RETRYABLE",
                "Only pending or needs_review orders can be retried.",
            ));
        }
        Ok(())
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, CommandError> {
        self.conn
            .lock()
            .map_err(|_| CommandError::new("DB_LOCK", "Database lock poisoned."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        CheckoutLine, CheckoutOrderDiscount, CheckoutPayment, HeldLine, HoldOrderRequest, Tax,
    };

    fn product(id: i64, name: &str, price: i64) -> Product {
        Product {
            id,
            name: name.to_string(),
            default_code: format!("SKU-{id}"),
            barcode: String::new(),
            image: String::new(),
            price,
            currency: "IDR".to_string(),
            tax_ids: vec![5],
            taxes: vec![],
            category_ids: vec![],
            category_names: vec![],
            active: true,
            available_in_pos: true,
            updated_at: "2026-12-01 08:00:00".to_string(),
        }
    }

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

    fn hold_request() -> HoldOrderRequest {
        HoldOrderRequest {
            lines: vec![HeldLine {
                product: product(1, "Kopi Susu", 2400000),
                qty: 1.0,
                discount: 0.0,
                subtotal: 2400000,
                tax: 264000,
                total: 2664000,
            }],
            subtotal: 2400000,
            discount: 0,
            tax: 264000,
            total: 2664000,
            note: String::new(),
            customer_id: None,
            order_discount: 0.0,
            order_discount_type: "percent".to_string(),
            order_discount_reason: String::new(),
        }
    }

    #[test]
    fn upsert_and_list_products() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        db.upsert_products(&[product(1, "Kopi Susu", 2400000), product(2, "Teh", 1800000)])
            .expect("insert");

        let products = db.list_products().expect("list");
        assert_eq!(products.len(), 2);
        assert_eq!(products[0].name, "Kopi Susu");

        db.upsert_products(&[product(1, "Kopi Susu Gula Aren", 2600000)])
            .expect("update");
        let products = db.list_products().expect("list");
        assert_eq!(products.len(), 2);
        assert_eq!(products[0].price, 2600000);
    }

    #[test]
    fn product_image_roundtrip() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let mut item = product(1, "Kopi Susu", 2400000);
        item.image = "data:image/png;base64,abc".to_string();
        db.upsert_products(&[item]).expect("insert");

        let products = db.list_products().expect("list");
        assert_eq!(products[0].image, "data:image/png;base64,abc");
    }

    #[test]
    fn meta_roundtrip() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        assert_eq!(db.get_meta("cursor").expect("get"), None);
        db.set_meta("cursor", "abc").expect("set");
        assert_eq!(db.get_meta("cursor").expect("get"), Some("abc".to_string()));
        db.clear_meta("cursor").expect("clear");
        assert_eq!(db.get_meta("cursor").expect("get"), None);
    }

    #[test]
    fn detects_products_with_missing_tax_details() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        db.upsert_products(&[product(1, "Kopi Susu", 2400000)])
            .expect("insert");
        assert!(db.has_missing_tax_details().expect("missing"));

        let mut taxed = product(1, "Kopi Susu", 2400000);
        taxed.taxes = vec![Tax {
            id: 5,
            name: "PPN 11%".to_string(),
            amount: 11.0,
            amount_type: "percent".to_string(),
            price_include: false,
            include_base_amount: false,
        }];
        db.upsert_products(&[taxed]).expect("update");
        assert!(!db.has_missing_tax_details().expect("missing"));
    }

    #[test]
    fn backup_creates_a_database_file() {
        let unique = format!(
            "titikpos-test-{}",
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        );
        let dir = std::env::temp_dir().join(unique);
        std::fs::create_dir_all(&dir).expect("create dir");
        let db = Db::open(&dir.join("titikpos.db")).expect("open db");
        let backup = db.backup(&dir.join("backups")).expect("backup");
        assert!(std::path::Path::new(&backup).exists());
        drop(db);
        std::fs::remove_dir_all(dir).expect("cleanup");
    }

    #[test]
    fn auto_backups_rotate_and_keep_restore_target() {
        let unique = format!(
            "titikpos-test-{}",
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        );
        let dir = std::env::temp_dir().join(unique);
        std::fs::create_dir_all(&dir).expect("create dir");
        let db = Db::open(&dir.join("titikpos.db")).expect("open db");
        let backups = dir.join("backups");
        let manual = PathBuf::from(db.backup(&backups).expect("manual backup"));
        for _ in 0..MAX_AUTO_BACKUPS + 2 {
            db.backup_auto(&backups, MAX_AUTO_BACKUPS, None)
                .expect("auto backup");
        }
        let auto_names = || {
            let mut names: Vec<String> = std::fs::read_dir(&backups)
                .expect("read backups")
                .flatten()
                .filter_map(|entry| entry.file_name().into_string().ok())
                .filter(|name| name.starts_with(AUTO_BACKUP_PREFIX) && name.ends_with(".db"))
                .collect();
            names.sort();
            names
        };
        let names = auto_names();
        assert_eq!(names.len(), MAX_AUTO_BACKUPS);
        assert!(manual.exists());

        let target = names[0].clone();
        db.request_restore(&backups, &target)
            .expect("request restore");
        assert!(backups.join(&target).exists());
        assert!(dir.join("titikpos.db.restore_pending").exists());
        assert_eq!(auto_names().len(), MAX_AUTO_BACKUPS + 1);

        drop(db);
        std::fs::remove_dir_all(dir).expect("cleanup");
    }

    #[test]
    fn daily_backup_runs_once_per_day() {
        let unique = format!(
            "titikpos-test-{}",
            Utc::now().timestamp_nanos_opt().unwrap_or(0)
        );
        let dir = std::env::temp_dir().join(unique);
        std::fs::create_dir_all(&dir).expect("create dir");
        let db = Db::open(&dir.join("titikpos.db")).expect("open db");
        let backups = dir.join("backups");
        let first = db.maybe_daily_backup(&backups).expect("daily backup");
        assert!(first.is_some_and(|path| Path::new(&path).exists()));
        assert!(db
            .maybe_daily_backup(&backups)
            .expect("daily once")
            .is_none());

        drop(db);
        std::fs::remove_dir_all(dir).expect("cleanup");
    }

    #[test]
    fn daily_report_sums_orders_and_payments() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        db.create_order(
            &checkout_request(),
            "order-1",
            "1",
            "device-a",
            "2026-12-03 08:00:00",
            None,
        )
        .expect("create order");
        let report = db.daily_report("2026-12-03").expect("report");
        assert_eq!(report["order_count"], 1);
        assert_eq!(report["total"], 2664000);
        assert_eq!(report["payments"][0]["amount"], 2664000);
        assert_eq!(report["pending_count"], 1);
        assert_eq!(report["void_count"], 0);

        db.void_order("order-1").expect("void order");
        let voided = db.daily_report("2026-12-03").expect("void report");
        assert_eq!(voided["order_count"], 0);
        assert_eq!(voided["total"], 0);
        assert_eq!(voided["void_count"], 1);
        assert_eq!(voided["void_total"], 2664000);
    }

    #[test]
    fn queues_and_syncs_a_refund_request() {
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
        db.mark_order_synced(
            "order-1",
            Some(42),
            Some("TitikPOS Dev - 000010"),
            Some("260-1-000010"),
        )
        .expect("mark synced");
        let return_request = db
            .create_return(
                "return-1",
                "order-1",
                "Wrong item",
                &[],
                "2026-12-01 09:00:00",
            )
            .expect("create return");
        assert_eq!(return_request.status, "pending");
        let pending = db.pending_returns().expect("pending returns");
        assert_eq!(pending.len(), 1);
        assert!(pending[0].payload.contains("order-1"));
        db.mark_return_synced("return-1", Some(43), Some("REFUND"), Some("260-1-000011"))
            .expect("mark return synced");
        assert!(db.pending_returns().expect("pending returns").is_empty());
    }

    #[test]
    fn voids_unsynced_order_and_clears_outbox() {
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
        db.void_order("order-1").expect("void");
        assert_eq!(
            db.order_status("order-1").expect("status"),
            Some("void".to_string())
        );
        assert!(db.pending_orders().expect("pending").is_empty());
        assert_eq!(db.pending_order_count().expect("count"), 0);
        assert!(db.void_order("order-1").is_err());
    }

    #[test]
    fn creates_local_order_with_outbox_and_receipt_sequence() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let order = db
            .create_order(
                &checkout_request(),
                "order-1",
                "1",
                "device-a",
                "2026-12-01 08:00:00",
                None,
            )
            .expect("create order");

        assert_eq!(order.provisional_number, "PRV-1-device-a-20261201-0001");
        assert_eq!(order.status, "pending");
        assert_eq!(order.change, 336000);
        assert_eq!(db.pending_order_count().expect("count"), 1);
        let pending = db.pending_orders().expect("pending");
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].id, "order-1");

        let second = db
            .create_order(
                &checkout_request(),
                "order-2",
                "1",
                "device-a",
                "2026-12-01 08:01:00",
                None,
            )
            .expect("create second order");
        assert_eq!(second.provisional_number, "PRV-1-device-a-20261201-0002");

        let orders = db.list_orders().expect("list orders");
        assert_eq!(orders.len(), 2);
        assert_eq!(orders[0].provisional_number, "PRV-1-device-a-20261201-0002");
        assert_eq!(orders[0].item_count, 1);
        assert!(orders[0].line_names.contains("Kopi Susu"));
        assert_eq!(orders[0].payment_method, "cash");

        let detail = db.get_order_detail("order-1").expect("detail");
        assert_eq!(detail.lines.len(), 1);
        assert_eq!(detail.lines[0].name, "Kopi Susu");
        assert_eq!(detail.payments.len(), 1);
        assert_eq!(detail.payments[0].method, "cash");

        db.mark_order_needs_review("order-1", "rejected by Odoo", Some("ORDER_REJECTED"))
            .expect("mark review");
        assert_eq!(
            db.order_status("order-1").expect("status"),
            Some("needs_review".to_string())
        );
        assert_eq!(db.pending_orders().expect("pending").len(), 1);
        db.retry_order("order-1").expect("retry");
        assert_eq!(
            db.order_status("order-1").expect("status"),
            Some("pending".to_string())
        );
        assert_eq!(db.pending_orders().expect("pending").len(), 2);
    }

    #[test]
    fn outbox_includes_order_discount_metadata() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let mut request = checkout_request();
        request.order_discount = Some(CheckoutOrderDiscount {
            r#type: "percent".to_string(),
            value: 10.0,
            reason: "promo".to_string(),
            coupon_code: None,
        });
        db.create_order(
            &request,
            "order-discount",
            "1",
            "device-a",
            "2026-12-01 08:00:00",
            None,
        )
        .expect("create order");

        let pending = db.pending_orders().expect("pending");
        let payload: serde_json::Value =
            serde_json::from_str(&pending[0].payload).expect("payload");
        assert_eq!(payload["order_discount"]["type"], "percent");
        assert_eq!(payload["order_discount"]["value"], 10.0);
        assert_eq!(payload["order_discount"]["reason"], "promo");
    }

    #[test]
    fn holds_resumes_and_checkout_consumes_draft() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let held = db
            .hold_order(
                &hold_request(),
                "hold-1",
                "1",
                "device-a",
                "2026-12-01 08:00:00",
                None,
            )
            .expect("hold order");
        assert_eq!(held.provisional_number, "HLD-1-device-a-20261201-0001");
        assert_eq!(held.status, "held");
        assert_eq!(db.pending_order_count().expect("pending"), 0);
        assert!(db.pending_orders().expect("outbox").is_empty());

        let summary = db.list_orders().expect("list");
        assert_eq!(summary.len(), 1);
        assert_eq!(summary[0].status, "held");
        assert_eq!(summary[0].payment_method, "");

        let resumed = db.get_held_order("hold-1").expect("resume");
        assert_eq!(resumed.lines.len(), 1);
        assert_eq!(resumed.lines[0].product.name, "Kopi Susu");
        assert_eq!(resumed.lines[0].total, 2664000);

        let updated = db
            .hold_order(
                &hold_request(),
                "unused-id",
                "1",
                "device-a",
                "2026-12-01 08:05:00",
                Some("hold-1"),
            )
            .expect("update hold");
        assert_eq!(updated.id, "hold-1");
        assert_eq!(updated.provisional_number, "HLD-1-device-a-20261201-0001");
        assert_eq!(db.list_orders().expect("list").len(), 1);

        db.create_order(
            &checkout_request(),
            "order-1",
            "1",
            "device-a",
            "2026-12-01 08:10:00",
            Some("hold-1"),
        )
        .expect("checkout held order");
        assert!(db.get_held_order("hold-1").is_err());
        assert_eq!(db.pending_order_count().expect("pending"), 1);
        assert_eq!(db.list_orders().expect("list").len(), 1);

        let second = db
            .hold_order(
                &hold_request(),
                "hold-2",
                "1",
                "device-a",
                "2026-12-01 08:15:00",
                None,
            )
            .expect("hold second order");
        assert_eq!(second.provisional_number, "HLD-1-device-a-20261201-0002");
        db.discard_held_order("hold-2").expect("discard");
        assert!(db.get_held_order("hold-2").is_err());
    }

    #[test]
    fn persists_order_discount_in_held_order() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let mut hold = hold_request();
        hold.order_discount = 15000.0;
        hold.order_discount_type = "amount".to_string();
        hold.order_discount_reason = "promo".to_string();
        db.hold_order(
            &hold,
            "hold-discount",
            "1",
            "device-a",
            "2026-12-01 08:00:00",
            None,
        )
        .expect("hold order");

        let resumed = db.get_held_order("hold-discount").expect("resume");
        assert_eq!(resumed.order_discount, 15000.0);
        assert_eq!(resumed.order_discount_type, "amount");
        assert_eq!(resumed.order_discount_reason, "promo");
    }

    #[test]
    fn persists_customer_id_in_held_order_and_outbox() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let mut hold = hold_request();
        hold.customer_id = Some(9);
        db.hold_order(
            &hold,
            "hold-customer",
            "1",
            "device-a",
            "2026-12-01 08:00:00",
            None,
        )
        .expect("hold with customer");
        let resumed = db.get_held_order("hold-customer").expect("resume");
        assert_eq!(resumed.customer_id, Some(9));

        let mut checkout = checkout_request();
        checkout.customer_id = Some(9);
        db.create_order(
            &checkout,
            "order-customer",
            "1",
            "device-a",
            "2026-12-01 08:10:00",
            Some("hold-customer"),
        )
        .expect("checkout with customer");
        let pending = db.pending_orders().expect("pending");
        assert_eq!(pending.len(), 1);
        assert!(pending[0].payload.contains("\"customer_id\":9"));
    }

    #[test]
    fn diagnostics_reports_local_counts_without_secrets() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        let checkout = checkout_request();
        db.create_order(
            &checkout,
            "order-diagnostics",
            "1",
            "device-a",
            "2026-12-01 08:10:00",
            None,
        )
        .expect("checkout");
        db.set_meta("customers", "[{\"id\":1},{\"id\":2}]")
            .expect("customers meta");
        db.set_meta("odoo_database", "titikpos").expect("db meta");

        let report = db.diagnostics().expect("diagnostics");
        assert_eq!(report["products"], 0);
        assert_eq!(report["customers_cached"], 2);
        assert_eq!(report["orders_by_status"]["pending"], 1);
        assert_eq!(report["outbox_pending"], 1);
        assert_eq!(report["database_configured"], true);
        assert_eq!(report["restore_pending"], false);
        assert!(!report.to_string().contains("titikpos"));
    }
}
