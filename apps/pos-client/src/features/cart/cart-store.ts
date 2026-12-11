import { create } from "zustand";

import type { Product } from "../../lib/api";

export type CartLine = {
  product: Product;
  qty: number;
  discount: number;
};

type CartState = {
  lines: CartLine[];
  note: string;
  customerId: number | null;
  orderDiscountType: "percent" | "amount";
  orderDiscountValue: number;
  orderDiscountReason: string;
  add: (product: Product) => void;
  increment: (productId: number) => void;
  decrement: (productId: number) => void;
  setQty: (productId: number, qty: number) => void;
  remove: (productId: number) => void;
  setDiscount: (productId: number, discount: number) => void;
  setNote: (note: string) => void;
  setCustomer: (customerId: number | null) => void;
  setOrderDiscount: (type: "percent" | "amount", value: number, reason: string) => void;
  setLines: (lines: CartLine[]) => void;
  clear: () => void;
};

export const useCartStore = create<CartState>((set) => ({
  lines: [],
  note: "",
  customerId: null,
  orderDiscountType: "percent",
  orderDiscountValue: 0,
  orderDiscountReason: "",
  add: (product) =>
    set((state) => {
      const existing = state.lines.some((line) => line.product.id === product.id);
      if (!existing) {
        return { lines: [...state.lines, { product, qty: 1, discount: 0 }] };
      }
      return {
        lines: state.lines.map((line) =>
          line.product.id === product.id ? { ...line, qty: line.qty + 1 } : line,
        ),
      };
    }),
  increment: (productId) =>
    set((state) => ({
      lines: state.lines.map((line) =>
        line.product.id === productId ? { ...line, qty: line.qty + 1 } : line,
      ),
    })),
  decrement: (productId) =>
    set((state) => ({
      lines: state.lines.flatMap((line) => {
        if (line.product.id !== productId) {
          return [line];
        }
        return line.qty > 1 ? [{ ...line, qty: line.qty - 1 }] : [];
      }),
    })),
  remove: (productId) =>
    set((state) => ({
      lines: state.lines.filter((line) => line.product.id !== productId),
    })),
  setQty: (productId, qty) =>
    set((state) => ({
      lines: state.lines.map((line) =>
        line.product.id === productId ? { ...line, qty: Math.max(1, Math.round(qty)) } : line,
      ),
    })),
  setDiscount: (productId, discount) =>
    set((state) => ({
      lines: state.lines.map((line) =>
        line.product.id === productId
          ? { ...line, discount: Math.min(Math.max(discount, 0), 100) }
          : line,
      ),
    })),
  setNote: (note) => set({ note }),
  setCustomer: (customerId) => set({ customerId }),
  setOrderDiscount: (type, value, reason) =>
    set({
      orderDiscountType: type,
      orderDiscountValue: Math.max(Number(value) || 0, 0),
      orderDiscountReason: reason,
    }),
  setLines: (lines) => set({ lines }),
  clear: () =>
    set({
      lines: [],
      note: "",
      customerId: null,
      orderDiscountType: "percent",
      orderDiscountValue: 0,
      orderDiscountReason: "",
    }),
}));

export type CartTotals = {
  itemCount: number;
  subtotal: number;
  discount: number;
};

export function cartTotals(lines: CartLine[]): CartTotals {
  return lines.reduce<CartTotals>(
    (totals, line) => ({
      itemCount: totals.itemCount + line.qty,
      subtotal:
        totals.subtotal +
        Math.round(line.product.price * line.qty * (1 - (line.discount ?? 0) / 100)),
      discount:
        totals.discount + Math.round(line.product.price * line.qty * ((line.discount ?? 0) / 100)),
    }),
    { itemCount: 0, subtotal: 0, discount: 0 },
  );
}
