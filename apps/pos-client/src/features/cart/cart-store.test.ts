import { beforeEach, describe, expect, it } from "vitest";

import type { Product } from "../../lib/api";
import { cartTotals, useCartStore } from "./cart-store";

const coffee: Product = {
  id: 1,
  name: "Kopi Susu",
  default_code: "KOPI-01",
  barcode: "",
  price: 2400000,
  currency: "IDR",
  tax_ids: [5],
  taxes: [],
  category_ids: [],
  active: true,
  available_in_pos: true,
  updated_at: "2026-12-01 08:00:00",
};

const tea: Product = {
  ...coffee,
  id: 2,
  name: "Teh",
  default_code: "TEH-01",
  price: 1800000,
};

beforeEach(() => {
  useCartStore.getState().clear();
});

describe("cart store", () => {
  it("merges the same product and appends new lines", () => {
    const { add } = useCartStore.getState();
    add(coffee);
    add(coffee);
    add(tea);

    const lines = useCartStore.getState().lines;
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ qty: 2 });
    expect(lines[1]).toMatchObject({ qty: 1 });
  });

  it("removes a line when quantity reaches zero", () => {
    const { add, decrement } = useCartStore.getState();
    add(coffee);
    decrement(coffee.id);

    expect(useCartStore.getState().lines).toHaveLength(0);
  });

  it("computes item count and subtotal in minor units", () => {
    const lines = [
      { product: coffee, qty: 2, discount: 0 },
      { product: tea, qty: 1, discount: 0 },
    ];

    expect(cartTotals(lines)).toEqual({
      itemCount: 3,
      subtotal: 6600000,
      discount: 0,
    });
  });

  it("sets an order note", () => {
    useCartStore.getState().setNote("Less sugar");
    expect(useCartStore.getState().note).toBe("Less sugar");
  });

  it("keeps the selected customer until the cart is cleared", () => {
    const { setCustomer, clear } = useCartStore.getState();
    setCustomer(7);
    expect(useCartStore.getState().customerId).toBe(7);
    clear();
    expect(useCartStore.getState().customerId).toBeNull();
  });

  it("sets a line discount", () => {
    const { add, setDiscount } = useCartStore.getState();
    add(coffee);
    setDiscount(coffee.id, 15);

    expect(useCartStore.getState().lines[0].discount).toBe(15);
  });

  it("stores and clears an order discount", () => {
    const { setOrderDiscount, clear } = useCartStore.getState();
    setOrderDiscount("percent", 15, "promo");
    expect(useCartStore.getState().orderDiscountType).toBe("percent");
    expect(useCartStore.getState().orderDiscountValue).toBe(15);
    expect(useCartStore.getState().orderDiscountReason).toBe("promo");
    clear();
    expect(useCartStore.getState().orderDiscountValue).toBe(0);
  });

  it("sets a line quantity with a minimum of one", () => {
    const { add, setQty } = useCartStore.getState();
    add(coffee);
    setQty(coffee.id, 4);
    expect(useCartStore.getState().lines[0].qty).toBe(4);
    setQty(coffee.id, 0);
    expect(useCartStore.getState().lines[0].qty).toBe(1);
  });

  it("replaces lines when resuming a held order", () => {
    const { add, setLines } = useCartStore.getState();
    add(coffee);
    setLines([{ product: tea, qty: 3, discount: 0 }]);

    expect(useCartStore.getState().lines).toEqual([{ product: tea, qty: 3, discount: 0 }]);
  });
});
