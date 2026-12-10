import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Currency, Product } from "../../lib/api";
import { strings } from "../../lib/strings";
import { CartPanel } from "./CartPanel";
import { useCartStore } from "./cart-store";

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
  taxes: [],
  category_ids: [],
  active: true,
  available_in_pos: true,
  updated_at: "2026-12-01 08:00:00",
};

beforeEach(() => {
  useCartStore.getState().clear();
});

describe("CartPanel", () => {
  it("starts empty with checkout disabled", () => {
    render(<CartPanel currency={currency} />);

    expect(screen.getByText(strings.pos.emptyCart)).toBeTruthy();
    const checkout = screen.getByRole("button", {
      name: strings.pos.checkout,
    }) as HTMLButtonElement;
    expect(checkout.disabled).toBe(true);
  });

  it("increments quantity and updates totals", () => {
    act(() => {
      useCartStore.getState().add(product);
    });
    render(<CartPanel currency={currency} />);

    fireEvent.click(screen.getByRole("button", { name: "Tambah Kopi Susu" }));

    expect(useCartStore.getState().lines[0].qty).toBe(2);
    expect(screen.getAllByText(/48\.000/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Jumlah Kopi Susu" }));
    expect(document.querySelector(".cart-line.editing")).toBeTruthy();
  });
});
