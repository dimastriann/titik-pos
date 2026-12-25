import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Currency, DailyReport } from "../../lib/api";
import { DataScreen } from "./DataScreen";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

const currency: Currency = {
  id: 1,
  name: "IDR",
  symbol: "Rp",
  decimal_places: 2,
};

const report: DailyReport = {
  date: "2026-12-03",
  order_count: 1,
  sales: 2400000,
  discount: 0,
  tax: 264000,
  total: 2664000,
  payments: [{ method: "cash", amount: 2664000, count: 1 }],
  products: [{ name: "Kopi Susu", qty: 1, total: 2664000 }],
  refund_count: 0,
  void_count: 0,
  void_total: 0,
  needs_review_count: 0,
  pending_count: 0,
  synced_count: 1,
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((command: string) => {
    if (command === "list_backups") {
      return Promise.resolve([]);
    }
    if (command === "daily_report") {
      return Promise.resolve(report);
    }
    if (command === "shift_history") {
      return Promise.resolve({
        items: [
          {
            id: 41,
            name: "TitikPOS Dev/00041",
            state: "closed",
            cashier_name: "Kasir Pagi",
            start_at: "2026-12-03 08:00:00",
            stop_at: "2026-12-03 17:00:00",
            opening_balance: 50000000,
            closing_balance: 51000000,
            closing_difference: 1000000,
            order_count: 3,
            sales: 1000000,
          },
        ],
      });
    }
    if (command === "export_daily_report") {
      return Promise.resolve("C:\\Users\\test\\Downloads\\titikpos-report.csv");
    }
    if (command === "export_diagnostics") {
      return Promise.resolve("C:\\Users\\test\\Downloads\\titikpos-diagnostics.json");
    }
    if (command === "get_printer_profile") {
      return Promise.resolve({ kind: "spool", host: "", port: 9100, drawer_kick: false });
    }
    return Promise.resolve(null);
  });
});

describe("DataScreen", () => {
  it("shows the daily report", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <DataScreen currency={currency} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Backup & laporan")).toBeTruthy();
    expect(await screen.findByText("Kopi Susu")).toBeTruthy();
    expect(await screen.findByText("TitikPOS Dev/00041")).toBeTruthy();
    expect(mockInvoke).toHaveBeenCalledWith("daily_report", { date: expect.any(String) });
    expect(mockInvoke).toHaveBeenCalledWith("shift_history", { limit: 20 });

    fireEvent.click(screen.getByRole("button", { name: "Ekspor CSV" }));
    expect(await screen.findByText(/Laporan tersimpan/)).toBeTruthy();
    expect(mockInvoke).toHaveBeenCalledWith("export_daily_report", {
      date: expect.any(String),
    });

    fireEvent.click(screen.getByRole("button", { name: "Ekspor diagnostik" }));
    expect(await screen.findByText(/Diagnostik tersimpan/)).toBeTruthy();
    expect(mockInvoke).toHaveBeenCalledWith("export_diagnostics");
  });
});
