import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Currency, OrderSummary } from "../../lib/api";
import { OrdersScreen } from "./OrdersScreen";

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

const today = new Date().toISOString().slice(0, 10);

const orders: OrderSummary[] = [
  {
    id: "order-1",
    provisional_number: "PRV-1-abc-0001",
    status: "synced",
    total: 2400000,
    created_at: `${today} 08:00:00`,
    item_count: 1,
    line_names: "Kopi Susu",
    payment_method: "cash",
    server_name: "POS/0001",
    server_reference: "260-1-000001",
    sync_error: null,
    sync_error_code: null,
    note: "",
  },
  {
    id: "order-2",
    provisional_number: "PRV-1-abc-0002",
    status: "pending",
    total: 1800000,
    created_at: `${today} 08:05:00`,
    item_count: 1,
    line_names: "Teh",
    payment_method: "bank",
    server_name: null,
    server_reference: null,
    sync_error: null,
    sync_error_code: null,
    note: "",
  },
];

function renderOrders(search = "", onResumeOrder?: (orderId: string) => void) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <OrdersScreen
        search={search}
        currency={currency}
        onOpenOrder={vi.fn()}
        onResumeOrder={onResumeOrder}
      />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue(orders);
});

describe("OrdersScreen", () => {
  it("renders local orders and statuses", async () => {
    renderOrders();
    expect(await screen.findByText("PRV-1-abc-0001")).toBeTruthy();
    expect(screen.getByText("POS/0001")).toBeTruthy();
    expect(screen.getByText("Tunai")).toBeTruthy();
  });

  it("filters by order search text", async () => {
    renderOrders("Kopi");
    expect(await screen.findByText("PRV-1-abc-0001")).toBeTruthy();
    expect(screen.queryByText("PRV-1-abc-0002")).toBeNull();
  });

  it("resumes a held order", async () => {
    mockInvoke.mockResolvedValue([
      {
        id: "hold-1",
        provisional_number: "HLD-1-abc-0001",
        status: "held",
        total: 1800000,
        created_at: `${today} 08:10:00`,
        item_count: 1,
        line_names: "Teh",
        payment_method: "",
        server_name: null,
        server_reference: null,
        sync_error: null,
        sync_error_code: null,
        note: "",
      },
    ]);
    const onResumeOrder = vi.fn();
    renderOrders("", onResumeOrder);

    expect(await screen.findByText("HLD-1-abc-0001")).toBeTruthy();
    expect(screen.getAllByText("Ditahan").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Lanjutkan" }));
    expect(onResumeOrder).toHaveBeenCalledWith("hold-1");
  });
});
