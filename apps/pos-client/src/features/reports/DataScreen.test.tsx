import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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
    if (command === "get_printer_profile") {
      return Promise.resolve({ kind: "spool", host: "", port: 9100, drawer_kick: false });
    }
    return Promise.resolve(null);
  });
});

describe("DataScreen", () => {
  it("shows the daily report and triggers a backup", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <DataScreen currency={currency} />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Backup & laporan")).toBeTruthy();
    expect(await screen.findByText("Kopi Susu")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Backup sekarang" }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("backup_database");
    });
  });
});
