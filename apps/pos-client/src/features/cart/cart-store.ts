import { create } from "zustand";

import type { Product } from "../../lib/api";

export type CartLine = {
  product: Product;
  qty: number;
};

type CartState = {
  lines: CartLine[];
  add: (product: Product) => void;
  increment: (productId: number) => void;
  decrement: (productId: number) => void;
  remove: (productId: number) => void;
  setLines: (lines: CartLine[]) => void;
  clear: () => void;
};

export const useCartStore = create<CartState>((set) => ({
  lines: [],
  add: (product) =>
    set((state) => {
      const existing = state.lines.some((line) => line.product.id === product.id);
      if (!existing) {
        return { lines: [...state.lines, { product, qty: 1 }] };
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
  setLines: (lines) => set({ lines }),
  clear: () => set({ lines: [] }),
}));

export type CartTotals = {
  itemCount: number;
  subtotal: number;
};

export function cartTotals(lines: CartLine[]): CartTotals {
  return lines.reduce<CartTotals>(
    (totals, line) => ({
      itemCount: totals.itemCount + line.qty,
      subtotal: totals.subtotal + line.product.price * line.qty,
    }),
    { itemCount: 0, subtotal: 0 },
  );
}
