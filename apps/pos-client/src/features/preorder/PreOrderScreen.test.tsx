import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DailyReport } from "../../lib/api";
import { PreOrderScreen } from "./PreOrderScreen";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

const report: DailyReport = {
  date: "2026-12-04",
  order_count: 4,
  sales: 9600000,
  discount: 0,
  tax: 1056000,
  total: 10656000,
  payments: [],
  products: [],
  refund_count: 0,
  void_count: 0,
  void_total: 0,
  needs_review_count: 0,
  pending_count: 0,
  synced_count: 4,
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((command: string) => {
    if (command === "daily_report") {
      return Promise.resolve(report);
    }
    return Promise.resolve(null);
  });
});

describe("PreOrderScreen", () => {
  it("opens a shift and allows offline continuation", async () => {
    const onOpened = vi.fn();
    const onContinueOffline = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PreOrderScreen
          currency={{
            id: 1,
            name: "IDR",
            symbol: "Rp",
            decimal_places: 2,
          }}
          online
          previousClosingBalance={83522000}
          pendingCount={2}
          reviewCount={1}
          onOpened={onOpened}
          onContinueOffline={onContinueOffline}
          onOpenReview={vi.fn()}
          onOpenSettings={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Buka shift")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Buka shift" }));
    await waitFor(() =>
      expect(mockInvoke).toHaveBeenCalledWith("open_shift", { openingBalance: 83522000 }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Lanjut offline" }));
    expect(onContinueOffline).toHaveBeenCalled();
    expect(onOpened).toHaveBeenCalled();
  });
});
