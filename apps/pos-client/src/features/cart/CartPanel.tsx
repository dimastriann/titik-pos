import { useState } from "react";
import { Numpad } from "../../components/Numpad";
import type { Currency, Customer, OrderSummary } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { calculateCartTotals, calculateLineTotals } from "../../lib/tax";
import { cartTotals, useCartStore } from "./cart-store";

type CartPanelProps = {
  currency: Currency;
  customers?: Customer[];
  selectedCustomerId?: number | null;
  onOpenCustomer?: () => void;
  heldOrders?: OrderSummary[];
  activeHoldId?: string | null;
  holdPending?: boolean;
  holdError?: string | null;
  onHold?: () => void;
  onResumeHeld?: (orderId: string) => void;
  onDiscardHeld?: (orderId: string) => void;
  onClear?: () => void;
  orderDiscountType?: "percent" | "amount";
  orderDiscountValue?: number;
  onOpenDiscount?: () => void;
  couponCode?: string | null;
  onOpenCoupons?: () => void;
  checkoutDisabled?: boolean;
  checkoutDisabledHint?: string;
  onCheckout?: () => void;
};

export function CartPanel({
  currency,
  customers = [],
  selectedCustomerId = null,
  onOpenCustomer,
  heldOrders = [],
  activeHoldId = null,
  holdPending = false,
  holdError = null,
  onHold,
  onResumeHeld,
  onDiscardHeld,
  onClear,
  orderDiscountType = "percent",
  orderDiscountValue = 0,
  onOpenDiscount,
  couponCode = null,
  onOpenCoupons,
  checkoutDisabled = false,
  checkoutDisabledHint,
  onCheckout,
}: CartPanelProps) {
  const lines = useCartStore((state) => state.lines);
  const increment = useCartStore((state) => state.increment);
  const decrement = useCartStore((state) => state.decrement);
  const setQty = useCartStore((state) => state.setQty);
  const remove = useCartStore((state) => state.remove);
  const setDiscount = useCartStore((state) => state.setDiscount);
  const note = useCartStore((state) => state.note);
  const setNote = useCartStore((state) => state.setNote);
  const clear = useCartStore((state) => state.clear);
  const itemCount = cartTotals(lines).itemCount;
  const orderDiscount =
    orderDiscountValue > 0 ? { type: orderDiscountType, value: orderDiscountValue } : null;
  const baseTotals = calculateCartTotals(lines, currency.decimal_places);
  const totals = calculateCartTotals(lines, currency.decimal_places, orderDiscount);
  const subtotalBeforeDiscounts = baseTotals.subtotal + baseTotals.discount;
  const orderDiscountLabel =
    orderDiscountType === "percent"
      ? `${orderDiscountValue}%`
      : formatMoney(orderDiscountValue, currency);
  const [editing, setEditing] = useState<{
    productId: number;
    field: "qty" | "discount";
    value: string;
  } | null>(null);

  const openEditor = (productId: number, field: "qty" | "discount", value: number) => {
    setEditing({ productId, field, value: value.toString() });
  };

  const updateEditing = (value: string) => {
    if (!editing) {
      return;
    }
    setEditing({ ...editing, value });
    const numeric = Number(value) || 0;
    if (editing.field === "qty") {
      setQty(editing.productId, numeric);
    } else {
      setDiscount(editing.productId, numeric);
    }
  };

  const selectedCustomer = customers.find((customer) => customer.id === selectedCustomerId) ?? null;
  const editingLine = lines.find((line) => line.product.id === editing?.productId) ?? null;

  return (
    <aside className={`cart-panel ${editing ? "editing" : ""}`} aria-label={strings.pos.cartTitle}>
      <div className="panel-head">
        <div>
          <h2>{strings.pos.cartTitle}</h2>
          <p className="muted">{strings.pos.cartCount(itemCount)}</p>
        </div>
        {lines.length > 0 ? (
          <div className="cart-head-actions">
            {onOpenCoupons ? (
              <button type="button" className="link-button" onClick={onOpenCoupons}>
                {couponCode ? `${strings.pos.couponTitle} ${couponCode}` : strings.pos.couponTitle}
              </button>
            ) : null}
            {onOpenDiscount ? (
              <button type="button" className="link-button" onClick={onOpenDiscount}>
                {orderDiscount
                  ? `${strings.pos.orderDiscount} ${orderDiscountLabel}`
                  : strings.pos.orderDiscount}
              </button>
            ) : null}
            {onHold ? (
              <button type="button" className="link-button" onClick={onHold} disabled={holdPending}>
                {holdPending ? strings.pos.holdingOrder : strings.pos.holdOrder}
              </button>
            ) : null}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                clear();
                onClear?.();
              }}
            >
              {strings.pos.clearCart}
            </button>
          </div>
        ) : null}
      </div>

      {onOpenCustomer ? (
        <button type="button" className="customer-button" onClick={onOpenCustomer}>
          <span className="customer-button-icon">{selectedCustomer ? "C" : "+"}</span>
          <span>{selectedCustomer?.name ?? strings.pos.customerGeneral}</span>
          <span className="customer-button-arrow">›</span>
        </button>
      ) : null}

      {lines.length === 0 ? (
        <p className="empty">{strings.pos.emptyCart}</p>
      ) : (
        <ul className="cart-lines">
          {lines.map(({ product, qty, discount }) => (
            <li
              key={product.id}
              className={`cart-line ${editing?.productId === product.id ? "editing" : ""}`}
            >
              <div className="cart-line-main">
                <strong className="cart-line-name" title={product.name}>
                  {product.name}
                </strong>
                <strong className="cart-line-total">
                  {formatMoney(
                    calculateLineTotals({ product, qty, discount }, currency.decimal_places).total,
                    currency,
                  )}
                </strong>
                <button
                  type="button"
                  className="icon-button cart-line-remove"
                  aria-label={strings.pos.remove(product.name)}
                  onClick={() => remove(product.id)}
                >
                  ×
                </button>
              </div>
              <div className="cart-line-detail">
                <span className="cart-line-unit">{formatMoney(product.price, currency)}</span>
                <button
                  type="button"
                  className="cart-line-discount"
                  aria-label={`${strings.pos.itemDiscount} ${product.name}`}
                  onClick={() => openEditor(product.id, "discount", discount)}
                >
                  {strings.pos.itemDiscount} {discount}%
                </button>
                <div className="qty-control">
                  <button
                    type="button"
                    aria-label={strings.pos.qtyDecrease(product.name)}
                    onClick={() => decrement(product.id)}
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="qty-value"
                    aria-label={`${strings.pos.qtyLabel} ${product.name}`}
                    onClick={() => openEditor(product.id, "qty", qty)}
                  >
                    {qty}
                  </button>
                  <button
                    type="button"
                    aria-label={strings.pos.qtyIncrease(product.name)}
                    onClick={() => increment(product.id)}
                  >
                    +
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {holdError ? (
        <p className="error-box" role="alert">
          {holdError}
        </p>
      ) : null}

      {heldOrders.length > 0 ? (
        <div className="held-orders">
          <div className="held-orders-head">
            <span>{strings.pos.heldOrders}</span>
            <b>{strings.pos.heldOrderCount(heldOrders.length)}</b>
          </div>
          <ul>
            {heldOrders.map((order) => (
              <li
                key={order.id}
                className={`held-order ${order.id === activeHoldId ? "active" : ""}`}
              >
                <div>
                  <strong>{order.provisional_number}</strong>
                  <small>
                    {order.item_count} item · {formatMoney(order.total, currency)}
                    {order.id === activeHoldId ? ` · ${strings.pos.heldActive}` : ""}
                  </small>
                </div>
                <div className="held-order-actions">
                  <button
                    type="button"
                    className="link-button"
                    onClick={() => onResumeHeld?.(order.id)}
                    disabled={!onResumeHeld}
                  >
                    {strings.pos.resumeOrder}
                  </button>
                  <button
                    type="button"
                    className="link-button danger"
                    onClick={() => onDiscardHeld?.(order.id)}
                    disabled={!onDiscardHeld}
                  >
                    {strings.pos.discardOrder}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <label className="cart-note">
        <span>{strings.pos.orderNote}</span>
        <textarea
          aria-label={strings.pos.orderNote}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={1}
          placeholder={strings.pos.orderNotePlaceholder}
        />
      </label>

      <div className="cart-summary">
        <div>
          <span>{strings.pos.itemSubtotal}</span>
          <strong>{formatMoney(subtotalBeforeDiscounts, currency)}</strong>
        </div>
        {baseTotals.discount > 0 ? (
          <div>
            <span>{strings.pos.itemDiscount}</span>
            <strong>-{formatMoney(baseTotals.discount, currency)}</strong>
          </div>
        ) : null}
        {orderDiscount ? (
          <div>
            <span>
              {strings.pos.orderDiscount} {orderDiscountLabel}
            </span>
            <strong>-{formatMoney(totals.orderDiscountBase, currency)}</strong>
          </div>
        ) : null}
        {totals.tax > 0 ? (
          <div>
            <span>{strings.pos.itemTax}</span>
            <strong>{formatMoney(totals.tax, currency)}</strong>
          </div>
        ) : null}
        <div className="cart-total">
          <span>{strings.pos.itemTotal}</span>
          <strong>{formatMoney(totals.total, currency)}</strong>
        </div>
      </div>

      {editing && editingLine ? (
        <div className="cart-numpad">
          <div className="cart-numpad-head">
            <div>
              <b>{editingLine.product.name}</b>
              <small>
                {editing.field === "qty" ? strings.pos.qtyLabel : strings.pos.itemDiscount}
              </small>
            </div>
            <button
              type="button"
              className="icon-button"
              aria-label={strings.pos.cancel}
              onClick={() => setEditing(null)}
            >
              X
            </button>
          </div>
          <div className="cart-numpad-controls">
            <div className="cart-numpad-modes">
              <button
                type="button"
                className={editing.field === "qty" ? "active" : ""}
                onClick={() =>
                  setEditing({
                    productId: editing.productId,
                    field: "qty",
                    value: editingLine.qty.toString(),
                  })
                }
              >
                {strings.pos.qtyLabel}
              </button>
              <button
                type="button"
                className={editing.field === "discount" ? "active" : ""}
                onClick={() =>
                  setEditing({
                    productId: editing.productId,
                    field: "discount",
                    value: editingLine.discount.toString(),
                  })
                }
              >
                {strings.pos.itemDiscount}
              </button>
            </div>
            <input
              className="cart-numpad-input"
              aria-label={strings.pos.editValue}
              inputMode="numeric"
              value={editing.value}
              onChange={(event) => updateEditing(event.target.value)}
            />
          </div>
          <Numpad value={editing.value} onChange={updateEditing} />
        </div>
      ) : null}

      <button
        type="button"
        className="checkout"
        disabled={lines.length === 0 || checkoutDisabled}
        onClick={onCheckout}
      >
        {strings.pos.checkout}
      </button>
      <p className="muted center">{checkoutDisabledHint ?? strings.pos.checkoutHint}</p>
    </aside>
  );
}
