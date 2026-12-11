import { describe, expect, it } from "vitest";

import type { Tax } from "./api";
import { calculateCartTotals, calculateLineTotals } from "./tax";

const ppn: Tax = {
  id: 5,
  name: "PPN 11%",
  amount: 11,
  amount_type: "percent",
  price_include: false,
  include_base_amount: false,
};

const includedPpn: Tax = {
  ...ppn,
  price_include: true,
};

describe("tax totals", () => {
  it("adds exclusive tax per line", () => {
    const line = { product: { price: 2400000, taxes: [ppn] }, qty: 2 };
    expect(calculateLineTotals(line, 2)).toEqual({
      discount: 0,
      subtotal: 4800000,
      tax: 528000,
      total: 5328000,
    });
  });

  it("extracts inclusive tax from the gross price", () => {
    const line = { product: { price: 2400000, taxes: [includedPpn] }, qty: 1 };
    expect(calculateLineTotals(line, 2)).toEqual({
      discount: 0,
      subtotal: 2162162,
      tax: 237838,
      total: 2400000,
    });
  });

  it("aggregates multiple cart lines", () => {
    const totals = calculateCartTotals(
      [
        { product: { price: 2400000, taxes: [ppn] }, qty: 1 },
        { product: { price: 1800000, taxes: [] }, qty: 1 },
      ],
      2,
    );
    expect(totals).toEqual({
      discount: 0,
      subtotal: 4200000,
      tax: 264000,
      total: 4464000,
      orderDiscount: 0,
      orderDiscountBase: 0,
    });
  });

  it("combines line and order discounts before tax", () => {
    const totals = calculateCartTotals(
      [{ product: { price: 1000000, taxes: [ppn] }, qty: 1, discount: 10 }],
      2,
      { type: "percent", value: 10 },
    );
    expect(totals.discount).toBe(190000);
    expect(totals.orderDiscountBase).toBe(90000);
    expect(totals.tax).toBe(89100);
    expect(totals.total).toBe(899100);
  });

  it("distributes a fixed order discount across cart lines", () => {
    const totals = calculateCartTotals(
      [
        { product: { price: 1000000, taxes: [ppn] }, qty: 1 },
        { product: { price: 500000, taxes: [] }, qty: 1 },
      ],
      2,
      { type: "amount", value: 150000 },
    );
    expect(totals.orderDiscountBase).toBe(150000);
    expect(totals.subtotal).toBe(1350000);
    expect(totals.tax).toBe(99000);
    expect(totals.total).toBe(1449000);
  });

  it("applies a line discount before tax", () => {
    const line = { product: { price: 2400000, taxes: [ppn] }, qty: 1, discount: 10 };
    expect(calculateLineTotals(line, 2)).toEqual({
      discount: 240000,
      subtotal: 2160000,
      tax: 237600,
      total: 2397600,
    });
  });
});
