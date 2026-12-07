import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Currency, ShiftSession } from "../../lib/api";
import { CashDialog } from "./CashDialog";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
}));

const mockInvoke = vi.mocked(invoke);

const currency: Currency = { id: 1, name: "IDR", symbol: "Rp", decimal_places: 2 };
const session: ShiftSession = {
  id: 1,
  name: "POS/0001",
  state: "opened",
  config_id: 1,
  currency: "IDR",
  opening_balance: 100000,
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue({ status: "ok", type: "in", amount: 5000000, reason: "" });
});

describe("CashDialog", () => {
  it("records a cash movement", async () => {
    const onSuccess = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <CashDialog currency={currency} session={session} onClose={vi.fn()} onSuccess={onSuccess} />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText("Jumlah"), { target: { value: "50000" } });
    fireEvent.change(screen.getByLabelText("Alasan"), { target: { value: "modal" } });
    fireEvent.click(screen.getByRole("button", { name: "Simpan kas" }));

    await waitFor(() => {
      expect(mockInvoke).toHaveBeenCalledWith("cash_in_out", {
        movementType: "in",
        amount: 5000000,
        reason: "modal",
      });
    });
    expect(onSuccess).toHaveBeenCalled();
  });
});
