import { describe, expect, it } from "vitest";

import { filterProducts, findExactMatches } from "./product-search";

const products = [
  { name: "Kopi Susu", default_code: "KS-01", barcode: "12345" },
  { name: "Kopi Hitam", default_code: "KH-01", barcode: "123456" },
  { name: "Teh Hangat", default_code: "TH-01", barcode: "999" },
];

describe("product search", () => {
  it("prefers an exact barcode over substring matches", () => {
    expect(findExactMatches(products, "12345").map((p) => p.name)).toEqual(["Kopi Susu"]);
    expect(filterProducts(products, "12345").map((p) => p.name)).toEqual(["Kopi Susu"]);
  });

  it("matches SKU case-insensitively", () => {
    expect(filterProducts(products, " kh-01 ").map((p) => p.name)).toEqual(["Kopi Hitam"]);
  });

  it("falls back to substring search for names", () => {
    expect(filterProducts(products, "kopi").map((p) => p.name)).toEqual([
      "Kopi Susu",
      "Kopi Hitam",
    ]);
  });

  it("returns all products for an empty query", () => {
    expect(filterProducts(products, "  ")).toEqual(products);
    expect(findExactMatches(products, "")).toEqual([]);
  });
});
