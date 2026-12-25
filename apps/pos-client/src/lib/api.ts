import { invoke } from "@tauri-apps/api/core";

export const DEFAULT_API_BASE_URL = "http://127.0.0.1:8069";

export function getApiBaseUrl(): Promise<string> {
  return invoke<string>("get_api_base_url");
}

export function setApiBaseUrl(url: string): Promise<string> {
  return invoke<string>("set_api_base_url", { url });
}

export function getOdooDatabase(): Promise<string> {
  return invoke<string | null>("get_odoo_database").then((value) => value ?? "");
}

export function setOdooDatabase(database: string): Promise<string> {
  return invoke<string | null>("set_odoo_database", { database }).then((value) => value ?? "");
}

export type DeviceSession = {
  device_uuid: string;
};

export type Currency = {
  id: number;
  name: string;
  symbol: string;
  decimal_places: number;
};

export type PaymentMethod = {
  id: number;
  name: string;
  type: "cash" | "bank" | "pay_later" | "online";
};

export type TaxConfig = {
  price_include: boolean;
  display: "none" | "subtotal" | "total";
};

export type Permissions = {
  can_close_shift: boolean;
  can_refund: boolean;
  can_void: boolean;
  can_settings: boolean;
  can_reports: boolean;
  can_manage_cash: boolean;
  can_approve_discount: boolean;
};

export type Coupon = {
  id: number;
  code: string;
  name: string;
  discount_type: "percent" | "amount";
  discount_value: number;
  min_subtotal: number;
  usage_limit: number;
  used_count: number;
  valid_from?: string | null;
  valid_until?: string | null;
};

export type Config = {
  outlet: { id: number; name: string };
  pos_config: { id: number; name: string; uuid: string };
  currency: Currency;
  payment_methods: PaymentMethod[];
  tax_config: TaxConfig;
  user: { id: number; name: string; login: string };
  permissions: Permissions;
  coupons: Coupon[];
};

export type ConfigEnvelope = {
  data: Config;
  source: "network" | "cache";
};

export type Tax = {
  id: number;
  name: string;
  amount: number;
  amount_type: "percent" | "fixed" | "division";
  price_include: boolean;
  include_base_amount: boolean;
};

export type Product = {
  id: number;
  name: string;
  default_code: string;
  barcode: string;
  image?: string;
  price: number;
  currency: string;
  tax_ids: number[];
  taxes: Tax[];
  category_ids: number[];
  category_names?: string[];
  active: boolean;
  available_in_pos: boolean;
  updated_at: string;
};

export type Customer = {
  id: number;
  name: string;
  phone: string;
  email: string;
  active: boolean;
  updated_at: string;
};

export type CatalogSyncResult = {
  upserted: number;
  pages: number;
  cursor: string | null;
  total: number;
};

export type CheckoutLine = {
  product_id: number;
  name: string;
  qty: number;
  unit_price: number;
  tax_ids: number[];
  discount: number;
  subtotal: number;
  tax: number;
  total: number;
};

export type CheckoutPayment = {
  payment_method_id: number;
  method: PaymentMethod["type"];
  amount: number;
  reference: string | null;
};

export type CheckoutOrderDiscount = {
  type: "percent" | "amount";
  value: number;
  reason: string;
  coupon_code?: string | null;
};

export type CheckoutRequest = {
  lines: CheckoutLine[];
  payments: CheckoutPayment[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  tendered: number;
  note: string;
  customer_id?: number | null;
  order_discount?: CheckoutOrderDiscount | null;
};

export type HeldLine = {
  product: Product;
  qty: number;
  discount: number;
  subtotal: number;
  tax: number;
  total: number;
};

export type HoldOrderRequest = {
  lines: HeldLine[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  note: string;
  customer_id?: number | null;
  order_discount?: number;
  order_discount_type?: "percent" | "amount";
  order_discount_reason?: string;
};

export type HeldOrder = {
  order: LocalOrder;
  lines: HeldLine[];
  customer_id?: number | null;
  order_discount?: number;
  order_discount_type?: "percent" | "amount";
  order_discount_reason?: string;
};

export type LocalOrder = {
  id: string;
  provisional_number: string;
  status: "held" | "pending" | "synced" | "needs_review" | "void";
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  tendered: number;
  change: number;
  created_at: string;
  note: string;
};

export type LocalReturn = {
  id: string;
  order_id: string;
  reason: string;
  status: string;
  created_at: string;
};

export type SyncSummary = {
  synced: number;
  needs_review: number;
  pending: number;
};

export type ShiftSession = {
  id: number;
  name: string;
  state: string;
  config_id: number;
  currency: string;
  opening_balance: number;
  cash_sales?: number | null;
  suggested_cash?: number | null;
};

export type ShiftStatus = {
  status: "open" | "closed";
  session: ShiftSession | null;
  closing: ShiftClosingData | null;
  previous_closing_balance: number;
};

export type ShiftHistoryItem = {
  id: number;
  name: string;
  state: string;
  cashier_name: string;
  start_at: string | null;
  stop_at: string | null;
  opening_balance: number;
  closing_balance: number | null;
  closing_difference: number | null;
  order_count: number;
  sales: number;
};

export type ShiftHistoryResponse = {
  items: ShiftHistoryItem[];
};

export type ShiftCashMove = {
  id: number;
  name: string;
  amount: number;
  date: string | null;
  cashier_name: string | null;
};

export type ShiftClosingCash = {
  payment_method_id: number;
  name: string;
  sales: number;
  opening: number;
  moves_total: number;
  moves: ShiftCashMove[];
  suggested: number;
};

export type ShiftClosingMethod = {
  payment_method_id: number;
  name: string;
  type: string;
  sales: number;
  payment_count: number;
  suggested: number;
};

export type ShiftClosingData = {
  order_count: number;
  order_amount: number;
  cash: ShiftClosingCash;
  methods: ShiftClosingMethod[];
};

export type ShiftClosingCount = {
  payment_method_id: number;
  amount: number;
};

export type CashMovementResult = {
  status: "ok";
  type: "in" | "out";
  amount: number;
  reason: string;
};

export type OrderSummary = {
  id: string;
  provisional_number: string;
  status: "held" | "pending" | "synced" | "needs_review" | "void";
  total: number;
  created_at: string;
  item_count: number;
  line_names: string;
  payment_method: string;
  server_name: string | null;
  server_reference: string | null;
  sync_error: string | null;
  sync_error_code: string | null;
  note: string;
};

export type OrderLineDetail = {
  product_id: number;
  name: string;
  qty: number;
  unit_price: number;
  tax_ids: number[];
  discount: number;
  subtotal: number;
  tax: number;
  total: number;
  server_line_id: number | null;
};

export type OrderPaymentDetail = {
  payment_method_id: number;
  method: string;
  amount: number;
  reference: string | null;
};

export type OrderDetail = {
  order: LocalOrder;
  lines: OrderLineDetail[];
  payments: OrderPaymentDetail[];
  server_name: string | null;
  server_reference: string | null;
  sync_error: string | null;
  sync_error_code: string | null;
  note: string;
};

export type Health = {
  status: string;
  service: string;
  version: string;
};

export function pairDevice(pairingCode: string): Promise<DeviceSession> {
  return invoke<DeviceSession>("pair_device", { pairingCode });
}

export function getDeviceSession(): Promise<DeviceSession | null> {
  return invoke<DeviceSession | null>("get_device_session");
}

export function clearDeviceSession(): Promise<void> {
  return invoke<void>("clear_device_session");
}

export function loadConfig(): Promise<ConfigEnvelope> {
  return invoke<ConfigEnvelope>("load_config");
}

export function heartbeat(): Promise<void> {
  return invoke<void>("heartbeat");
}

export function checkoutOrder(
  request: CheckoutRequest,
  holdOrderId: string | null = null,
): Promise<LocalOrder> {
  return invoke<LocalOrder>("checkout_order", { request, holdOrderId });
}

export function holdOrder(
  request: HoldOrderRequest,
  holdOrderId: string | null = null,
): Promise<LocalOrder> {
  return invoke<LocalOrder>("hold_order", { request, holdOrderId });
}

export function resumeHeldOrder(orderId: string): Promise<HeldOrder> {
  return invoke<HeldOrder>("resume_held_order", { orderId });
}

export function discardHeldOrder(orderId: string): Promise<void> {
  return invoke<void>("discard_held_order", { orderId });
}

export function syncPendingOrders(): Promise<SyncSummary> {
  return invoke<SyncSummary>("sync_pending_orders");
}

export function getOrderStatus(orderId: string): Promise<string | null> {
  return invoke<string | null>("get_order_status", { orderId });
}

export function pendingOrderCount(): Promise<number> {
  return invoke<number>("pending_order_count");
}

export function getShiftStatus(): Promise<ShiftStatus> {
  return invoke<ShiftStatus>("shift_status");
}

export function getShiftHistory(limit = 20): Promise<ShiftHistoryResponse> {
  return invoke<ShiftHistoryResponse>("shift_history", { limit });
}

export function openShift(openingBalance: number, notes?: string): Promise<void> {
  return invoke<void>("open_shift", { openingBalance, notes });
}

export function cashInOut(
  movementType: "in" | "out",
  amount: number,
  reason?: string,
): Promise<CashMovementResult> {
  return invoke<CashMovementResult>("cash_in_out", {
    movementType,
    amount,
    reason: reason ?? null,
  });
}

export function closeShift(
  countedCash: number,
  paymentMethods: ShiftClosingCount[] = [],
): Promise<void> {
  return invoke<void>("close_shift", { countedCash, paymentMethods });
}

export function listOrders(): Promise<OrderSummary[]> {
  return invoke<OrderSummary[]>("list_orders");
}

export async function listHeldOrders(): Promise<OrderSummary[]> {
  const orders = await listOrders();
  return orders.filter((order) => order.status === "held");
}

export function getOrderDetail(orderId: string): Promise<OrderDetail> {
  return invoke<OrderDetail>("get_order_detail", { orderId });
}

export function retryOrder(orderId: string): Promise<void> {
  return invoke<void>("retry_order", { orderId });
}

export function voidOrder(orderId: string): Promise<void> {
  return invoke<void>("void_order", { orderId });
}

export type CustomerDisplayLine = {
  name: string;
  qty: number;
  total: number;
};

export type CustomerDisplayPayment = {
  name: string;
  amount: number;
};

export type CustomerDisplayPayload = {
  lines: CustomerDisplayLine[];
  item_count: number;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  payments: CustomerDisplayPayment[];
  change: number;
  state: "draft" | "paid";
  note: string;
  outlet: string;
  cashier: string;
};

export type PrinterProfile = {
  kind: "spool" | "network";
  host: string;
  port: number;
  drawer_kick: boolean;
};

export type BackupFile = {
  name: string;
  path: string;
  size: number;
  created_at: string;
};

export type DailyPayment = {
  method: string;
  amount: number;
  count: number;
};

export type DailyProduct = {
  name: string;
  qty: number;
  total: number;
};

export type DailyReport = {
  date: string;
  order_count: number;
  sales: number;
  discount: number;
  tax: number;
  total: number;
  payments: DailyPayment[];
  products: DailyProduct[];
  refund_count: number;
  void_count: number;
  void_total: number;
  needs_review_count: number;
  pending_count: number;
  synced_count: number;
};

export function printReceipt(orderId: string): Promise<string> {
  return invoke<string>("print_receipt", { orderId, fiscalCopy: false });
}

export function printFiscalCopy(orderId: string): Promise<string> {
  return invoke<string>("print_receipt", { orderId, fiscalCopy: true });
}

export function openCustomerDisplay(): Promise<void> {
  return invoke<void>("open_customer_display");
}

export function closeCustomerDisplay(): Promise<void> {
  return invoke<void>("close_customer_display");
}

export function getCustomerDisplayState(): Promise<CustomerDisplayPayload> {
  return invoke<CustomerDisplayPayload>("get_customer_display_state");
}

export function setCustomerDisplayState(payload: CustomerDisplayPayload): Promise<void> {
  return invoke<void>("set_customer_display_state", { payload });
}

export function getPrinterProfile(): Promise<PrinterProfile> {
  return invoke<PrinterProfile>("get_printer_profile");
}

export function setPrinterProfile(profile: PrinterProfile): Promise<void> {
  return invoke<void>("set_printer_profile", { profile });
}

export function backupDatabase(): Promise<string> {
  return invoke<string>("backup_database");
}

export function backupBeforeUpdate(): Promise<string> {
  return invoke<string>("backup_before_update");
}

export function syncPendingReturns(): Promise<SyncSummary> {
  return invoke<SyncSummary>("sync_pending_returns");
}

export function requestRefund(
  orderId: string,
  reason?: string,
  lineIds?: number[],
): Promise<LocalReturn> {
  return invoke<LocalReturn>("request_refund", {
    orderId,
    reason: reason ?? null,
    lineIds: lineIds ?? [],
  });
}

export function retryReturnRequest(returnId: string): Promise<void> {
  return invoke<void>("retry_return", { returnId });
}

export function listBackups(): Promise<BackupFile[]> {
  return invoke<BackupFile[]>("list_backups");
}

export function restoreBackup(name: string): Promise<void> {
  return invoke<void>("restore_backup", { name });
}

export function dailyReport(date?: string): Promise<DailyReport> {
  return invoke<DailyReport>("daily_report", { date: date ?? null });
}

export function exportDailyReport(date: string): Promise<string> {
  return invoke<string>("export_daily_report", { date });
}

export function exportDiagnostics(): Promise<string> {
  return invoke<string>("export_diagnostics");
}

export function syncCatalog(): Promise<CatalogSyncResult> {
  return invoke<CatalogSyncResult>("sync_catalog");
}

export function listProducts(): Promise<Product[]> {
  return invoke<Product[]>("list_products");
}

export function listCustomers(): Promise<Customer[]> {
  return invoke<Customer[]>("list_customers");
}

export type CreateCustomerInput = {
  name: string;
  phone: string;
  email: string;
};

export function createCustomer(input: CreateCustomerInput): Promise<Customer> {
  return invoke<Customer>("create_customer", {
    name: input.name,
    phone: input.phone || null,
    email: input.email || null,
  });
}

export function backendHealth(): Promise<Health> {
  return invoke<Health>("backend_health");
}
