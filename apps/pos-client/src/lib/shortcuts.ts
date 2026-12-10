export type ShortcutState = {
  screen: string;
  receiptOpen: boolean;
  shiftDialogOpen: boolean;
  paymentOpen: boolean;
  discountDialogOpen: boolean;
  customerDialogOpen: boolean;
  cashDialogOpen: boolean;
  actionMenuOpen: boolean;
  orderDetailOpen: boolean;
  cartCount: number;
  canPay: boolean;
};

export type ShortcutAction =
  | "focusProductSearch"
  | "focusOrderSearch"
  | "closeOverlay"
  | "openPayment"
  | null;

export function resolveShortcut(key: string, state: ShortcutState): ShortcutAction {
  if (key === "F2" && state.screen === "pos") {
    return "focusProductSearch";
  }
  if (key === "F3" && state.screen === "orders") {
    return "focusOrderSearch";
  }
  if (key === "Escape") {
    if (
      state.receiptOpen ||
      state.shiftDialogOpen ||
      state.paymentOpen ||
      state.discountDialogOpen ||
      state.customerDialogOpen ||
      state.cashDialogOpen ||
      state.actionMenuOpen ||
      state.orderDetailOpen ||
      state.screen !== "pos"
    ) {
      return "closeOverlay";
    }
    return null;
  }
  if (
    key === "F4" &&
    state.screen === "pos" &&
    !state.receiptOpen &&
    !state.shiftDialogOpen &&
    !state.paymentOpen &&
    !state.discountDialogOpen &&
    !state.customerDialogOpen &&
    !state.cashDialogOpen &&
    !state.actionMenuOpen &&
    !state.orderDetailOpen &&
    state.cartCount > 0 &&
    state.canPay
  ) {
    return "openPayment";
  }
  return null;
}
