import { describe, expect, it } from "vitest";

import { resolveShortcut, type ShortcutState } from "./shortcuts";

const base: ShortcutState = {
  screen: "pos",
  receiptOpen: false,
  shiftDialogOpen: false,
  paymentOpen: false,
  discountDialogOpen: false,
  customerDialogOpen: false,
  cashDialogOpen: false,
  actionMenuOpen: false,
  orderDetailOpen: false,
  cartCount: 2,
  canPay: true,
};

describe("resolveShortcut", () => {
  it("focuses product and order search", () => {
    expect(resolveShortcut("F2", base)).toBe("focusProductSearch");
    expect(resolveShortcut("F3", { ...base, screen: "orders" })).toBe("focusOrderSearch");
    expect(resolveShortcut("F2", { ...base, screen: "orders" })).toBeNull();
  });

  it("opens payment with F4 when the cart is payable", () => {
    expect(resolveShortcut("F4", base)).toBe("openPayment");
    expect(resolveShortcut("F4", { ...base, cartCount: 0 })).toBeNull();
    expect(resolveShortcut("F4", { ...base, canPay: false })).toBeNull();
  });

  it("does not open payment on top of another overlay", () => {
    expect(resolveShortcut("F4", { ...base, paymentOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, customerDialogOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, discountDialogOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, cashDialogOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, actionMenuOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, receiptOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, shiftDialogOpen: true })).toBeNull();
    expect(resolveShortcut("F4", { ...base, orderDetailOpen: true })).toBeNull();
  });

  it("closes the topmost overlay with Escape", () => {
    expect(resolveShortcut("Escape", base)).toBeNull();
    expect(resolveShortcut("Escape", { ...base, receiptOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, shiftDialogOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, paymentOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, customerDialogOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, discountDialogOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, cashDialogOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, actionMenuOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, orderDetailOpen: true })).toBe("closeOverlay");
    expect(resolveShortcut("Escape", { ...base, screen: "settings" })).toBe("closeOverlay");
  });
});
