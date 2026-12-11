import type { Tax } from "./api";

export type TaxableLine = {
  product: {
    price: number;
    taxes?: Tax[];
  };
  qty: number;
  discount?: number;
};

export type OrderDiscount = {
  type: "percent" | "amount";
  value: number;
};

export type LineTotals = {
  discount: number;
  subtotal: number;
  tax: number;
  total: number;
};

export type CartTotals = LineTotals & {
  orderDiscount: number;
  orderDiscountBase: number;
};

export const MAX_CASHIER_ORDER_DISCOUNT = 20;

function clampPercent(value: number): number {
  return Math.min(Math.max(Number(value) || 0, 0), 100);
}

export function combineDiscountPercent(lineDiscount: number, orderDiscount: number): number {
  const lineRate = clampPercent(lineDiscount) / 100;
  const orderRate = clampPercent(orderDiscount) / 100;
  return (1 - (1 - lineRate) * (1 - orderRate)) * 100;
}

function grossAfterLineDiscount(line: TaxableLine): number {
  const gross = line.product.price * line.qty;
  return Math.round(gross * (1 - clampPercent(line.discount ?? 0) / 100));
}

export function applyOrderDiscount<T extends TaxableLine>(
  lines: T[],
  orderDiscount?: OrderDiscount | null,
): T[] {
  if (!orderDiscount || orderDiscount.value <= 0) {
    return lines;
  }
  if (orderDiscount.type === "percent") {
    return lines.map((line) => ({
      ...line,
      discount: combineDiscountPercent(line.discount ?? 0, orderDiscount.value),
    }));
  }

  const bases = lines.map(grossAfterLineDiscount);
  const totalBase = bases.reduce((sum, value) => sum + value, 0);
  if (totalBase <= 0) {
    return lines;
  }
  const target = Math.min(Math.round(orderDiscount.value), totalBase);
  const rawShares = bases.map((base) => (target * base) / totalBase);
  const shares = rawShares.map(Math.floor);
  let remainder = target - shares.reduce((sum, value) => sum + value, 0);
  const order = rawShares
    .map((raw, index) => ({ index, fraction: raw - Math.floor(raw) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let index = 0; remainder > 0; index += 1) {
    shares[order[index % order.length].index] += 1;
    remainder -= 1;
  }

  return lines.map((line, index) => {
    const gross = line.product.price * line.qty;
    if (gross <= 0) {
      return { ...line, discount: 0 };
    }
    const adjustedBase = Math.max(bases[index] - shares[index], 0);
    return {
      ...line,
      discount: clampPercent((1 - adjustedBase / gross) * 100),
    };
  });
}

export function calculateLineTotals(line: TaxableLine, decimalPlaces: number): LineTotals {
  const rate = clampPercent(line.discount ?? 0) / 100;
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

function sumLines(lines: TaxableLine[], decimalPlaces: number): LineTotals {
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

export function calculateCartTotals(
  lines: TaxableLine[],
  decimalPlaces: number,
  orderDiscount?: OrderDiscount | null,
): CartTotals {
  const base = sumLines(lines, decimalPlaces);
  const totals = sumLines(applyOrderDiscount(lines, orderDiscount), decimalPlaces);
  if (!orderDiscount || orderDiscount.value <= 0) {
    return { ...totals, orderDiscount: 0, orderDiscountBase: 0 };
  }
  return {
    ...totals,
    orderDiscount: Math.max(base.total - totals.total, 0),
    orderDiscountBase: Math.max(base.subtotal - totals.subtotal, 0),
  };
}
