import type { Tax } from "./api";

export type TaxableLine = {
  product: {
    price: number;
    taxes?: Tax[];
  };
  qty: number;
};

export type LineTotals = {
  subtotal: number;
  tax: number;
  total: number;
};

export function calculateLineTotals(line: TaxableLine, decimalPlaces: number): LineTotals {
  const gross = line.product.price * line.qty;
  let subtotal = gross;
  let tax = 0;

  for (const item of line.product.taxes ?? []) {
    if (item.amount_type === "percent") {
      const rate = item.amount / 100;
      if (item.price_include) {
        const included = Math.round(gross - gross / (1 + rate));
        subtotal -= included;
        tax += included;
      } else {
        tax += Math.round(gross * rate);
      }
    } else if (item.amount_type === "fixed") {
      const amount = Math.round(item.amount * 10 ** decimalPlaces * line.qty);
      if (item.price_include) {
        subtotal -= amount;
        tax += amount;
      } else {
        tax += amount;
      }
    }
  }

  return { subtotal, tax, total: subtotal + tax };
}

export function calculateCartTotals(lines: TaxableLine[], decimalPlaces: number): LineTotals {
  return lines.reduce<LineTotals>(
    (totals, line) => {
      const lineTotals = calculateLineTotals(line, decimalPlaces);
      return {
        subtotal: totals.subtotal + lineTotals.subtotal,
        tax: totals.tax + lineTotals.tax,
        total: totals.total + lineTotals.total,
      };
    },
    { subtotal: 0, tax: 0, total: 0 },
  );
}
