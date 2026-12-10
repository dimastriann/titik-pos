import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Currency, Product } from "../../lib/api";
import { ProductGrid } from "./ProductGrid";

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

describe("ProductGrid", () => {
  it("renders the product and calls onAdd", () => {
    const onAdd = vi.fn();
    render(<ProductGrid products={[product]} currency={currency} onAdd={onAdd} />);

    expect(screen.getByText("Kopi Susu")).toBeTruthy();
    expect(screen.getByText(/24\.000/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Tambah Kopi Susu ke pesanan" }));
    expect(onAdd).toHaveBeenCalledWith(product);
  });

  it("renders the cached product image when present", () => {
    const image = "data:image/png;base64,abc";
    const { container } = render(
      <ProductGrid products={[{ ...product, image }]} currency={currency} onAdd={vi.fn()} />,
    );

    expect(container.querySelector(".product-image img")?.getAttribute("src")).toBe(image);
  });
});
