use std::path::Path;
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection, OptionalExtension};

use crate::error::CommandError;
use crate::models::Product;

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
    category_ids TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    available_in_pos INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"#;

#[derive(Clone)]
pub struct Db {
    conn: Arc<Mutex<Connection>>,
}

impl Db {
    pub fn open(path: &Path) -> Result<Self, CommandError> {
        let conn = Connection::open(path)?;
        conn.execute_batch(SCHEMA)?;
        Ok(Self {
            conn: Arc::new(Mutex::new(conn)),
        })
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
                    tax_ids, category_ids, active, available_in_pos, updated_at
                ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    default_code = excluded.default_code,
                    barcode = excluded.barcode,
                    price = excluded.price,
                    currency = excluded.currency,
                    tax_ids = excluded.tax_ids,
                    category_ids = excluded.category_ids,
                    active = excluded.active,
                    available_in_pos = excluded.available_in_pos,
                    updated_at = excluded.updated_at",
            )?;

            for product in products {
                let tax_ids = serde_json::to_string(&product.tax_ids)?;
                let category_ids = serde_json::to_string(&product.category_ids)?;
                stmt.execute(params![
                    product.id,
                    product.name,
                    product.default_code,
                    product.barcode,
                    product.price,
                    product.currency,
                    tax_ids,
                    category_ids,
                    if product.active { 1 } else { 0 },
                    if product.available_in_pos { 1 } else { 0 },
                    product.updated_at,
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
                    tax_ids, category_ids, active, available_in_pos, updated_at
             FROM products
             WHERE active = 1 AND available_in_pos = 1
             ORDER BY name COLLATE NOCASE",
        )?;

        let rows = stmt.query_map([], |row| {
            let tax_ids: String = row.get(6)?;
            let category_ids: String = row.get(7)?;
            Ok(Product {
                id: row.get(0)?,
                name: row.get(1)?,
                default_code: row.get(2)?,
                barcode: row.get(3)?,
                price: row.get(4)?,
                currency: row.get(5)?,
                tax_ids: serde_json::from_str(&tax_ids).unwrap_or_default(),
                category_ids: serde_json::from_str(&category_ids).unwrap_or_default(),
                active: row.get::<_, i64>(8)? != 0,
                available_in_pos: row.get::<_, i64>(9)? != 0,
                updated_at: row.get(10)?,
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

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>, CommandError> {
        self.conn
            .lock()
            .map_err(|_| CommandError::new("DB_LOCK", "Database lock poisoned."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn product(id: i64, name: &str, price: i64) -> Product {
        Product {
            id,
            name: name.to_string(),
            default_code: format!("SKU-{id}"),
            barcode: String::new(),
            price,
            currency: "IDR".to_string(),
            tax_ids: vec![5],
            category_ids: vec![],
            active: true,
            available_in_pos: true,
            updated_at: "2026-12-01 08:00:00".to_string(),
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
    fn meta_roundtrip() {
        let db = Db::open(Path::new(":memory:")).expect("open db");
        assert_eq!(db.get_meta("cursor").expect("get"), None);
        db.set_meta("cursor", "abc").expect("set");
        assert_eq!(db.get_meta("cursor").expect("get"), Some("abc".to_string()));
        db.clear_meta("cursor").expect("clear");
        assert_eq!(db.get_meta("cursor").expect("get"), None);
    }
}
