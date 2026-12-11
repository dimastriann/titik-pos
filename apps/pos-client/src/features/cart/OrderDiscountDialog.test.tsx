import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Currency, Product } from "../../lib/api";
import { OrderDiscountDialog } from "./OrderDiscountDialog";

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
  tax_ids: [],
  taxes: [],
  category_ids: [],
  active: true,
  available_in_pos: true,
  updated_at: "2026-12-01 08:00:00",
};

const lines = [{ product, qty: 1, discount: 0 }];

describe("OrderDiscountDialog", () => {
  it("applies a discount for a manager", () => {
    const onApply = vi.fn();
    render(
      <OrderDiscountDialog
        currency={currency}
        lines={lines}
        orderDiscountType="percent"
        orderDiscountValue={0}
        orderDiscountReason=""
        canApprove
        onApply={onApply}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("Diskon (%)"), { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan diskon" }));

    expect(onApply).toHaveBeenCalledWith("percent", 25, "promo");
  });

  it("applies a fixed amount discount", () => {
    const onApply = vi.fn();
    render(
      <OrderDiscountDialog
        currency={currency}
        lines={lines}
        orderDiscountType="percent"
        orderDiscountValue={0}
        orderDiscountReason=""
        canApprove
        onApply={onApply}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Nominal" }));
    fireEvent.change(screen.getByLabelText("Diskon (nominal)"), {
      target: { value: "5000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Terapkan diskon" }));

    expect(onApply).toHaveBeenCalledWith("amount", 500000, "promo");
  });

  it("blocks a cashier above the approval threshold", () => {
    render(
      <OrderDiscountDialog
        currency={currency}
        lines={lines}
        orderDiscountType="percent"
        orderDiscountValue={0}
        orderDiscountReason=""
        canApprove={false}
        onApply={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.change(screen.getByLabelText("Diskon (%)"), { target: { value: "25" } });

    expect(screen.getByText(/melebihi batas kasir/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Terapkan diskon" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
