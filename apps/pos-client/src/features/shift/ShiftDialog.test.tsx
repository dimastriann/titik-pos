import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Currency, ShiftClosingData, ShiftSession } from "../../lib/api";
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
  id: 130,
  name: "TitikPOS Dev/00130",
  state: "opened",
  config_id: 1,
  currency: "IDR",
  opening_balance: 57992000,
  cash_sales: 25530000,
  suggested_cash: 83522000,
};

const closing: ShiftClosingData = {
  order_count: 3,
  order_amount: 25530000,
  cash: {
    payment_method_id: 1,
    name: "Tunai",
    sales: 25530000,
    opening: 57992000,
    moves_total: 0,
    moves: [],
    suggested: 83522000,
  },
  methods: [
    {
      payment_method_id: 2,
      name: "Kartu / QRIS",
      type: "bank",
      sales: 1000000,
      payment_count: 1,
      suggested: 1000000,
    },
  ],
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

  it("defaults opening cash from the previous closing balance", async () => {
    render(
      <ShiftDialog
        mode="open"
        currency={currency}
        session={null}
        previousClosingBalance={50000000}
        outletName="Kopi Senja"
        cashierName="Dimas"
        deviceName="DEV-01"
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect((screen.getByLabelText("Saldo awal kas") as HTMLInputElement).value).toBe("500000");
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
      paymentMethods: [],
    });
  });

  it("shows the Odoo suggestion but starts counted cash at zero", async () => {
    render(
      <ShiftDialog
        mode="close"
        currency={currency}
        session={session}
        outletName="Kopi Senja"
        cashierName="Dimas"
        deviceName="DEV-01"
        onClose={vi.fn()}
        onSuccess={vi.fn()}
      />,
    );

    expect((screen.getByLabelText("Kas akhir dihitung") as HTMLInputElement).value).toBe("0");
    expect(screen.getByText("Kas akhir seharusnya")).toBeTruthy();
    expect(screen.getByText("Penjualan tunai")).toBeTruthy();
  });

  it("shows every payment method and sends all counted amounts", async () => {
    const onSuccess = vi.fn();
    render(
      <ShiftDialog
        mode="close"
        currency={currency}
        session={session}
        closing={closing}
        outletName="Kopi Senja"
        cashierName="Dimas"
        deviceName="DEV-01"
        onClose={vi.fn()}
        onSuccess={onSuccess}
      />,
    );

    expect((screen.getByLabelText("Kas akhir dihitung Tunai") as HTMLInputElement).value).toBe(
      "835220",
    );
    expect(
      (screen.getByLabelText("Kas akhir dihitung Kartu / QRIS") as HTMLInputElement).value,
    ).toBe("10000");
    fireEvent.change(screen.getByLabelText("Kas akhir dihitung Tunai"), {
      target: { value: "835220" },
    });
    fireEvent.change(screen.getByLabelText("Kas akhir dihitung Kartu / QRIS"), {
      target: { value: "10000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tutup" }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalled();
    });
    expect(mockInvoke).toHaveBeenCalledWith("close_shift", {
      countedCash: 83522000,
      paymentMethods: [
        { payment_method_id: 1, amount: 83522000 },
        { payment_method_id: 2, amount: 1000000 },
      ],
    });
  });
});
