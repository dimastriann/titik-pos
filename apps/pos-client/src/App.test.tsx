import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import type { Config, ConfigEnvelope, Product } from "./lib/api";
import { strings } from "./lib/strings";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

const config: Config = {
  outlet: { id: 1, name: "Kopi Senja" },
  pos_config: { id: 1, name: "TitikPOS Dev", uuid: "config-uuid" },
  currency: { id: 1, name: "IDR", symbol: "Rp", decimal_places: 2 },
  payment_methods: [{ id: 1, name: "Tunai", type: "cash" }],
  tax_config: { price_include: false, display: "none" },
  user: { id: 2, name: "Dimas", login: "dimas" },
  permissions: {
    can_close_shift: true,
    can_refund: true,
    can_void: true,
    can_settings: true,
    can_reports: true,
    can_manage_cash: true,
    can_approve_discount: true,
  },
  coupons: [],
};

const envelope: ConfigEnvelope = { data: config, source: "network" };

const product: Product = {
  id: 1,
  name: "Kopi Susu",
  default_code: "KOPI-01",
  barcode: "",
  price: 2400000,
  currency: "IDR",
  tax_ids: [],
  taxes: [],
  category_ids: [],
  active: true,
  available_in_pos: true,
  updated_at: "2026-12-01 08:00:00",
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((command: string) => {
    switch (command) {
      case "get_device_session":
        return Promise.resolve({ device_uuid: "device-uuid" });
      case "load_config":
        return Promise.resolve(envelope);
      case "list_products":
        return Promise.resolve([product]);
      case "shift_status":
        return Promise.resolve({ status: "open", session: null });
      case "pending_order_count":
        return Promise.resolve(0);
      default:
        return Promise.resolve(null);
    }
  });
});

describe("App", () => {
  it("renders the paired POS with cached catalog", async () => {
    render(<App />);

    expect(await screen.findByRole("heading", { name: "Kopi Senja" })).toBeTruthy();
    expect(await screen.findByText("Kopi Susu")).toBeTruthy();
    expect(screen.getByText("Kopi Senja · Dimas")).toBeTruthy();
  });

  it("returns to pairing after forgetting the device", async () => {
    render(<App />);

    await screen.findByRole("heading", { name: "Kopi Senja" });
    fireEvent.click(screen.getByRole("button", { name: strings.pos.actions }));
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(strings.pos.logout) }));

    expect(await screen.findByRole("heading", { name: strings.pairing.title })).toBeTruthy();
  });
});
