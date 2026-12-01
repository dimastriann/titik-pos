import { invoke } from "@tauri-apps/api/core";

export const API_BASE_URL = "http://127.0.0.1:8069";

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

export type Config = {
  outlet: { id: number; name: string };
  pos_config: { id: number; name: string; uuid: string };
  currency: Currency;
  payment_methods: PaymentMethod[];
  tax_config: TaxConfig;
  user: { id: number; name: string; login: string };
};

export type ConfigEnvelope = {
  data: Config;
  source: "network" | "cache";
};

export type Product = {
  id: number;
  name: string;
  default_code: string;
  barcode: string;
  price: number;
  currency: string;
  tax_ids: number[];
  category_ids: number[];
  active: boolean;
  available_in_pos: boolean;
  updated_at: string;
};

export type CatalogSyncResult = {
  upserted: number;
  pages: number;
  cursor: string | null;
  total: number;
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

export function syncCatalog(): Promise<CatalogSyncResult> {
  return invoke<CatalogSyncResult>("sync_catalog");
}

export function listProducts(): Promise<Product[]> {
  return invoke<Product[]>("list_products");
}

export function backendHealth(): Promise<Health> {
  return invoke<Health>("backend_health");
}
