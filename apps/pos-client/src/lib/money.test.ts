import { describe, expect, it } from "vitest";

import { formatMoney } from "./money";

describe("formatMoney", () => {
  it("formats minor units using the configured decimals", () => {
    const formatted = formatMoney(2400000, { name: "IDR", decimal_places: 2 });
    expect(formatted).toContain("24.000");
  });

  it("supports zero-decimal currencies", () => {
    const formatted = formatMoney(1500, { name: "IDR", decimal_places: 0 });
    expect(formatted).toContain("1.500");
  });
});
