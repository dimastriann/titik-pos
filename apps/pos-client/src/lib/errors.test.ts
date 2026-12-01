import { describe, expect, it } from "vitest";

import { toApiError } from "./errors";

describe("toApiError", () => {
  it("keeps the backend error shape", () => {
    expect(toApiError({ code: "UNAUTHORIZED", message: "Token tidak valid." })).toEqual({
      code: "UNAUTHORIZED",
      message: "Token tidak valid.",
    });
  });

  it("normalizes Error instances", () => {
    expect(toApiError(new Error("boom"))).toEqual({
      code: "CLIENT_ERROR",
      message: "boom",
    });
  });

  it("falls back for unknown values", () => {
    expect(toApiError(42)).toEqual({
      code: "CLIENT_ERROR",
      message: "Terjadi kesalahan tak terduga.",
    });
  });
});
