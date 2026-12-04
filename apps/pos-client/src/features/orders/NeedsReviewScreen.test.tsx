import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Currency, OrderSummary } from "../../lib/api";
import { NeedsReviewScreen } from "./NeedsReviewScreen";

const currency: Currency = {
  id: 1,
  name: "IDR",
  symbol: "Rp",
  decimal_places: 2,
};

const order: OrderSummary = {
  id: "order-1",
  provisional_number: "PRV-1-dev-20261203-0001",
  status: "needs_review",
  total: 2664000,
  created_at: "2026-12-03 08:00:00",
  item_count: 1,
  line_names: "Kopi Susu",
  payment_method: "cash",
  server_name: null,
  server_reference: null,
  sync_error: "PRICE_MISMATCH: order total mismatch",
  sync_error_code: "PRICE_MISMATCH",
  note: "",
};

describe("NeedsReviewScreen", () => {
  it("shows rejected orders and retry actions", () => {
    const onRetry = vi.fn();
    const onRetryAll = vi.fn();
    render(
      <NeedsReviewScreen
        orders={[order]}
        currency={currency}
        retryingIds={[]}
        retryingAll={false}
        onOpenOrder={vi.fn()}
        onRetry={onRetry}
        onRetryAll={onRetryAll}
      />,
    );

    expect(screen.getByText("PRV-1-dev-20261203-0001")).toBeTruthy();
    expect(screen.getByText("PRICE_MISMATCH: order total mismatch")).toBeTruthy();
    expect(screen.getByText("Sinkronkan katalog lalu coba lagi.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    fireEvent.click(screen.getByRole("button", { name: "Coba semua" }));
    expect(onRetry).toHaveBeenCalledWith("order-1");
    expect(onRetryAll).toHaveBeenCalled();
  });

  it("shows an empty state", () => {
    render(
      <NeedsReviewScreen
        orders={[]}
        currency={currency}
        retryingIds={[]}
        retryingAll={false}
        onOpenOrder={vi.fn()}
        onRetry={vi.fn()}
        onRetryAll={vi.fn()}
      />,
    );
    expect(screen.getByText("Tidak ada order yang perlu ditinjau.")).toBeTruthy();
  });
});
