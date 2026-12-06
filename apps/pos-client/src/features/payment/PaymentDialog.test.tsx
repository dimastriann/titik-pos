import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Currency, LocalOrder, Product } from "../../lib/api";
import { PaymentDialog } from "./PaymentDialog";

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

const product: Product = {
  id: 1,
  name: "Kopi Susu",
  default_code: "KOPI-01",
  barcode: "",
  price: 2400000,
  currency: "IDR",
  tax_ids: [5],
  taxes: [
    {
      id: 5,
      name: "PPN 11%",
      amount: 11,
      amount_type: "percent",
      price_include: false,
      include_base_amount: false,
    },
  ],
  category_ids: [],
  active: true,
  available_in_pos: true,
  updated_at: "2026-12-01 08:00:00",
};

const order: LocalOrder = {
  id: "order-1",
  provisional_number: "PRV-1-device-a-20261201-0001",
  status: "pending",
  subtotal: 2400000,
  discount: 0,
  tax: 264000,
  total: 2664000,
  tendered: 3000000,
  change: 336000,
  created_at: "2026-12-01 08:00:00",
  note: "",
};

beforeEach(() => {
  mockInvoke.mockReset();
  mockInvoke.mockResolvedValue(order);
});

describe("PaymentDialog", () => {
  it("submits a taxed cash payment including the local order request", async () => {
    const onPaid = vi.fn();
    render(
      <PaymentDialog
        currency={currency}
        lines={[{ product, qty: 1, discount: 0 }]}
        note=""
        customerId={7}
        paymentMethods={[{ id: 1, name: "Tunai", type: "cash" }]}
        onClose={vi.fn()}
        onPaid={onPaid}
      />,
    );

    fireEvent.change(screen.getByLabelText("Uang diterima"), {
      target: { value: "30000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bayar sekarang" }));

    await waitFor(() => {
      expect(onPaid).toHaveBeenCalledWith(order, {
        methodName: "Tunai",
        change: 336000,
      });
    });
    expect(mockInvoke).toHaveBeenCalledWith("checkout_order", {
      holdOrderId: null,
      request: expect.objectContaining({
        subtotal: 2400000,
        tax: 264000,
        total: 2664000,
        tendered: 3000000,
        customer_id: 7,
        payments: [
          expect.objectContaining({
            payment_method_id: 1,
            method: "cash",
            amount: 2664000,
          }),
        ],
      }),
    });
  });

  it("blocks cash below the total", () => {
    render(
      <PaymentDialog
        currency={currency}
        lines={[{ product, qty: 1, discount: 0 }]}
        note=""
        paymentMethods={[{ id: 1, name: "Tunai", type: "cash" }]}
        onClose={vi.fn()}
        onPaid={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("Uang diterima"), {
      target: { value: "1000" },
    });
    expect(
      (screen.getByRole("button", { name: "Bayar sekarang" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByText("Uang diterima kurang dari total.")).toBeTruthy();
  });

  it("splits a payment across cash and card methods", async () => {
    const onPaid = vi.fn();
    render(
      <PaymentDialog
        currency={currency}
        lines={[{ product, qty: 1, discount: 0 }]}
        note=""
        paymentMethods={[
          { id: 1, name: "Tunai", type: "cash" },
          { id: 2, name: "Kartu", type: "bank" },
        ]}
        onClose={vi.fn()}
        onPaid={onPaid}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Kartu Debit/ }));
    fireEvent.change(screen.getByLabelText("Jumlah bayar Kartu"), {
      target: { value: "10000" },
    });
    fireEvent.change(screen.getByLabelText("Nomor referensi"), {
      target: { value: "QRIS-123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Tunai Cash/ }));
    fireEvent.change(screen.getByLabelText("Uang diterima"), {
      target: { value: "20000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bayar sekarang" }));

    await waitFor(() => {
      expect(onPaid).toHaveBeenCalledWith(order, {
        methodName: "Tunai + Kartu",
        change: 336000,
      });
    });
    expect(mockInvoke).toHaveBeenCalledWith("checkout_order", {
      holdOrderId: null,
      request: expect.objectContaining({
        total: 2664000,
        tendered: 3000000,
        payments: expect.arrayContaining([
          expect.objectContaining({
            payment_method_id: 1,
            method: "cash",
            amount: 1664000,
          }),
          expect.objectContaining({
            payment_method_id: 2,
            method: "bank",
            amount: 1000000,
            reference: "QRIS-123",
          }),
        ]),
      }),
    });
  });
});
