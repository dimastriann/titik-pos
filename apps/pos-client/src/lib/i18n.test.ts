import { describe, expect, it } from "vitest";

import { getLocale, otherLocale } from "./i18n";

describe("i18n", () => {
  it("defaults to English", () => {
    const original = localStorage.getItem("titikpos.locale");
    localStorage.removeItem("titikpos.locale");
    expect(getLocale()).toBe("en");
    expect(otherLocale()).toBe("id");
    if (original) {
      localStorage.setItem("titikpos.locale", original);
    } else {
      localStorage.removeItem("titikpos.locale");
    }
  });

  it("reads the stored locale", () => {
    const original = localStorage.getItem("titikpos.locale");
    localStorage.setItem("titikpos.locale", "id");
    expect(getLocale()).toBe("id");
    expect(otherLocale()).toBe("en");
    if (original) {
      localStorage.setItem("titikpos.locale", original);
    } else {
      localStorage.removeItem("titikpos.locale");
    }
  });
});
