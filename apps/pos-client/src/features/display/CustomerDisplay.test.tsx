import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CustomerDisplay } from "./CustomerDisplay";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockImplementation((command: string) => {
    if (command === "get_customer_display_state") {
      return Promise.resolve({
        lines: [{ name: "Kopi Susu", qty: 2, total: 5328000 }],
        item_count: 2,
        subtotal: 4800000,
        discount: 0,
        tax: 528000,
        total: 5328000,
        payments: [],
        change: 0,
        state: "draft",
        note: "",
        outlet: "Kopi Senja",
        cashier: "Dimas",
      });
    }
    return Promise.resolve(null);
  });
});

describe("CustomerDisplay", () => {
  it("shows the synced cart state", async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CustomerDisplay />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Pesanan Anda")).toBeTruthy();
    expect(await screen.findByText("Kopi Susu")).toBeTruthy();
    expect(mockInvoke).toHaveBeenCalledWith("get_customer_display_state");
  });

  it("shows the payment confirmation after checkout", async () => {
    mockInvoke.mockImplementation((command: string) => {
      if (command === "get_customer_display_state") {
        return Promise.resolve({
          lines: [{ name: "Kopi Susu", qty: 2, total: 5328000 }],
          item_count: 2,
          subtotal: 4800000,
          discount: 0,
          tax: 528000,
          total: 5328000,
          payments: [{ name: "Tunai", amount: 5328000 }],
          change: 0,
          state: "paid",
          note: "",
          outlet: "Kopi Senja",
          cashier: "Dimas",
        });
      }
      return Promise.resolve(null);
    });
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CustomerDisplay />
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Pembayaran berhasil")).toBeTruthy();
    expect(screen.getByText("Metode: Tunai")).toBeTruthy();
  });
});
