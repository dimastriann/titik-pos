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
pub struct Tax {
    pub id: i64,
    pub name: String,
    pub amount: f64,
    pub amount_type: String,
    pub price_include: bool,
    pub include_base_amount: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: i64,
    pub name: String,
    pub default_code: String,
    pub barcode: String,
    #[serde(default)]
    pub image: String,
    pub price: i64,
    pub currency: String,
    pub tax_ids: Vec<i64>,
    pub taxes: Vec<Tax>,
    pub category_ids: Vec<i64>,
    pub category_names: Vec<String>,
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

#[derive(Debug, Deserialize)]
pub struct CustomerPage {
    pub items: Vec<Customer>,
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

#[derive(Debug, Deserialize)]
pub struct CheckoutLine {
    pub product_id: i64,
    pub name: String,
    pub qty: f64,
    pub unit_price: i64,
    pub tax_ids: Vec<i64>,
    #[serde(default)]
    pub discount: f64,
    pub subtotal: i64,
    pub tax: i64,
    pub total: i64,
}

#[derive(Debug, Deserialize)]
pub struct CheckoutPayment {
    pub payment_method_id: i64,
    pub method: String,
    pub amount: i64,
    pub reference: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct CheckoutOrderDiscount {
    pub r#type: String,
    pub value: f64,
    #[serde(default)]
    pub reason: String,
    #[serde(default)]
    pub coupon_code: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CheckoutRequest {
    pub lines: Vec<CheckoutLine>,
    pub payments: Vec<CheckoutPayment>,
    pub subtotal: i64,
    #[serde(default)]
    pub discount: i64,
    pub tax: i64,
    pub total: i64,
    pub tendered: i64,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub customer_id: Option<i64>,
    #[serde(default)]
    pub order_discount: Option<CheckoutOrderDiscount>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HeldLine {
    pub product: Product,
    pub qty: f64,
    pub discount: f64,
    pub subtotal: i64,
    pub tax: i64,
    pub total: i64,
}

#[derive(Debug, Deserialize)]
pub struct HoldOrderRequest {
    pub lines: Vec<HeldLine>,
    pub subtotal: i64,
    pub discount: i64,
    pub tax: i64,
    pub total: i64,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub customer_id: Option<i64>,
    #[serde(default)]
    pub order_discount: f64,
    #[serde(default = "default_discount_type")]
    pub order_discount_type: String,
    #[serde(default)]
    pub order_discount_reason: String,
}

fn default_discount_type() -> String {
    "percent".to_string()
}

#[derive(Debug, Serialize)]
pub struct HeldOrder {
    pub order: LocalOrder,
    pub lines: Vec<HeldLine>,
    pub customer_id: Option<i64>,
    pub order_discount: f64,
    pub order_discount_type: String,
    pub order_discount_reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Customer {
    pub id: i64,
    pub name: String,
    pub phone: String,
    pub email: String,
    pub active: bool,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
pub struct LocalOrder {
    pub id: String,
    pub provisional_number: String,
    pub status: String,
    pub subtotal: i64,
    pub discount: i64,
    pub tax: i64,
    pub total: i64,
    pub tendered: i64,
    pub change: i64,
    pub created_at: String,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct SyncSummary {
    pub synced: usize,
    pub needs_review: usize,
    pub pending: usize,
}

#[derive(Debug, Serialize)]
pub struct OrderSummary {
    pub id: String,
    pub provisional_number: String,
    pub status: String,
    pub total: i64,
    pub created_at: String,
    pub item_count: i64,
    pub line_names: String,
    pub payment_method: String,
    pub server_name: Option<String>,
    pub server_reference: Option<String>,
    pub sync_error: Option<String>,
    pub sync_error_code: Option<String>,
    pub note: String,
}

#[derive(Debug, Serialize)]
pub struct OrderLineDetail {
    pub product_id: i64,
    pub name: String,
    pub qty: f64,
    pub unit_price: i64,
    pub tax_ids: Vec<i64>,
    pub discount: f64,
    pub subtotal: i64,
    pub tax: i64,
    pub total: i64,
    pub server_line_id: Option<i64>,
}

#[derive(Debug, Serialize)]
pub struct OrderPaymentDetail {
    pub payment_method_id: i64,
    pub method: String,
    pub amount: i64,
    pub reference: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct OrderDetail {
    pub order: LocalOrder,
    pub lines: Vec<OrderLineDetail>,
    pub payments: Vec<OrderPaymentDetail>,
    pub server_name: Option<String>,
    pub server_reference: Option<String>,
    pub sync_error: Option<String>,
    pub sync_error_code: Option<String>,
    pub note: String,
}

#[derive(Debug, Clone)]
pub struct PendingOrder {
    pub id: String,
    pub payload: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalReturn {
    pub id: String,
    pub order_id: String,
    pub reason: String,
    pub status: String,
    pub created_at: String,
}

#[derive(Debug, Clone)]
pub struct PendingReturn {
    pub id: String,
    pub payload: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ShiftSession {
    pub id: i64,
    pub name: String,
    pub state: String,
    pub config_id: i64,
    pub currency: String,
    pub opening_balance: i64,
    pub cash_sales: Option<i64>,
    pub suggested_cash: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomerDisplayLine {
    pub name: String,
    pub qty: f64,
    pub total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomerDisplayPayment {
    pub name: String,
    pub amount: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CustomerDisplayPayload {
    pub lines: Vec<CustomerDisplayLine>,
    pub item_count: i64,
    pub subtotal: i64,
    pub discount: i64,
    pub tax: i64,
    pub total: i64,
    pub payments: Vec<CustomerDisplayPayment>,
    pub change: i64,
    pub state: String,
    pub note: String,
    pub outlet: String,
    pub cashier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PrinterProfile {
    pub kind: String,
    pub host: String,
    pub port: u16,
    pub drawer_kick: bool,
}

impl Default for PrinterProfile {
    fn default() -> Self {
        Self {
            kind: "spool".to_string(),
            host: String::new(),
            port: 9100,
            drawer_kick: false,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct BackupFile {
    pub name: String,
    pub path: String,
    pub size: u64,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ShiftClosingCash {
    pub payment_method_id: i64,
    pub name: String,
    pub sales: i64,
    pub opening: i64,
    pub suggested: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ShiftClosingMethod {
    pub payment_method_id: i64,
    pub name: String,
    pub r#type: String,
    pub sales: i64,
    pub payment_count: i64,
    pub suggested: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ShiftClosingData {
    pub order_count: i64,
    pub order_amount: i64,
    pub cash: ShiftClosingCash,
    pub methods: Vec<ShiftClosingMethod>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ShiftClosingCount {
    pub payment_method_id: i64,
    pub amount: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ShiftStatusResponse {
    pub status: String,
    pub session: Option<ShiftSession>,
    pub closing: Option<ShiftClosingData>,
    pub previous_closing_balance: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShiftHistoryItem {
    pub id: i64,
    pub name: String,
    pub state: String,
    pub cashier_name: String,
    pub start_at: Option<String>,
    pub stop_at: Option<String>,
    pub opening_balance: i64,
    pub closing_balance: Option<i64>,
    pub closing_difference: Option<i64>,
    pub order_count: i64,
    pub sales: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ShiftHistoryResponse {
    pub items: Vec<ShiftHistoryItem>,
}
