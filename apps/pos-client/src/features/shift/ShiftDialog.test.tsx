import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Currency, ShiftSession } from "../../lib/api";
import { ShiftDialog } from "./ShiftDialog";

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

const session: ShiftSession = {
  id: 2,
  name: "TitikPOS Dev/00130",
  state: "opened",
  config_id: 1,
  currency: "IDR",
  opening_balance: 57992000,
  cash_sales: 25530000,
  suggested_cash: 83522000,
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue(undefined);
});

describe("ShiftDialog", () => {
  it("opens a shift with the entered opening balance", async () => {
    const onSuccess = vi.fn();
    render(
      <ShiftDialog
        mode="open"
        currency={currency}
        session={null}
        outletName="Kopi Senja"
        cashierName="Dimas"
        deviceName="DEV-01"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
    );

    fireEvent.change(screen.getByLabelText("Saldo awal kas"), {
      target: { value: "100000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Buka" }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled();
    });
    expect(mockInvoke).toHaveBeenCalledWith(
      "open_shift",
      expect.objectContaining({ openingBalance: 10000000 }),
    );
  });

  it("closes a shift with the counted cash", async () => {
    const onSuccess = vi.fn();
    render(
      <ShiftDialog
        mode="close"
        currency={currency}
        session={null}
        outletName="Kopi Senja"
        cashierName="Dimas"
        deviceName="DEV-01"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
    );

    fireEvent.change(screen.getByLabelText("Kas akhir dihitung"), {
      target: { value: "250000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled();
    });
    expect(mockInvoke).toHaveBeenCalledWith("close_shift", {
      countedCash: 25000000,
    });
  });

  it("prefills closing cash with Odoo suggested amount", async () => {
    const onSuccess = vi.fn();
    render(
      <ShiftDialog
        mode="close"
        currency={currency}
        session={session}
        outletName="Kopi Senja"
        cashierName="Dimas"
        deviceName="DEV-01"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
    );

    const input = screen.getByLabelText("Kas akhir dihitung") as HTMLInputElement;
    expect(input.value).toBe("835220");
    expect(screen.getByText("Saran kas akhir")).toBeTruthy();
    expect(screen.getByText("Penjualan tunai")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled();
    });
    expect(mockInvoke).toHaveBeenCalledWith("close_shift", {
      countedCash: 83522000,
    });
  });
});
