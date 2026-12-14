import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Coupon, Currency } from "../../lib/api";
import { CouponDialog } from "./CouponDialog";

const currency: Currency = {
  id: 1,
  name: "IDR",
  symbol: "Rp",
  decimal_places: 2,
};

const coupons: Coupon[] = [
  {
    id: 1,
    code: "DISKON10",
    name: "Diskon 10%",
    discount_type: "percent",
    discount_value: 10,
    min_subtotal: 0,
    usage_limit: 10,
    used_count: 0,
  },
  {
    id: 2,
    code: "HEMAT50",
    name: "Hemat Rp 50.000",
    discount_type: "amount",
    discount_value: 5000000,
    min_subtotal: 10000000,
    usage_limit: 1,
    used_count: 0,
  },
  {
    id: 3,
    code: "USED",
    name: "Sudah dipakai",
    discount_type: "percent",
    discount_value: 10,
    min_subtotal: 0,
    usage_limit: 1,
    used_count: 1,
  },
];

describe("CouponDialog", () => {
  it("applies an eligible coupon", () => {
    const onApply = vi.fn();
    render(
      <CouponDialog
        coupons={coupons}
        currency={currency}
        subtotal={2000000}
        onApply={onApply}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /DISKON10/ }));
    fireEvent.click(screen.getByRole("button", { name: "Gunakan kupon" }));

    expect(onApply).toHaveBeenCalledWith(coupons[0]);
  });

  it("blocks a coupon below its minimum spend", () => {
    render(
      <CouponDialog
        coupons={coupons}
        currency={currency}
        subtotal={1000000}
        onApply={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /HEMAT50/ }));

    expect(screen.getByText(/Minimal belanja/)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Gunakan kupon" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("blocks a coupon that reached its usage limit", () => {
    render(
      <CouponDialog
        coupons={coupons}
        currency={currency}
        subtotal={2000000}
        onApply={vi.fn()}
        onRemove={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /USED/ }));

    expect(screen.getByText("Kupon sudah mencapai batas pemakaian.")).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: "Gunakan kupon" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
