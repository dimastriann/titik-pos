import type { Tax } from "./api";

export type TaxableLine = {
  product: {
    price: number;
    taxes?: Tax[];
  };
  qty: number;
  discount?: number;
};

export type LineTotals = {
  discount: number;
  subtotal: number;
  tax: number;
  total: number;
};

export function calculateLineTotals(line: TaxableLine, decimalPlaces: number): LineTotals {
  const rate = Math.min(Math.max(line.discount ?? 0, 0), 100) / 100;
  const gross = line.product.price * line.qty;
  const subtotalBeforeTax = Math.round(gross * (1 - rate));
  const discount = gross - subtotalBeforeTax;
  let subtotal = subtotalBeforeTax;
  let tax = 0;

  for (const item of line.product.taxes ?? []) {
    if (item.amount_type === "percent") {
      const taxRate = item.amount / 100;
      if (item.price_include) {
        const included = Math.round(subtotalBeforeTax - subtotalBeforeTax / (1 + taxRate));
        subtotal -= included;
        tax += included;
      } else {
        tax += Math.round(subtotalBeforeTax * taxRate);
      }
    } else if (item.amount_type === "fixed") {
      const amount = Math.round(item.amount * 10 ** decimalPlaces * line.qty * (1 - rate));
      if (item.price_include) {
        subtotal -= amount;
        tax += amount;
      } else {
        tax += amount;
      }
    }
  }

  return { discount, subtotal, tax, total: subtotal + tax };
}

export function calculateCartTotals(lines: TaxableLine[], decimalPlaces: number): LineTotals {
  return lines.reduce<LineTotals>(
    (totals, line) => {
      const lineTotals = calculateLineTotals(line, decimalPlaces);
      return {
        discount: totals.discount + lineTotals.discount,
        subtotal: totals.subtotal + lineTotals.subtotal,
        tax: totals.tax + lineTotals.tax,
        total: totals.total + lineTotals.total,
      };
    },
    { discount: 0, subtotal: 0, tax: 0, total: 0 },
  );
}
