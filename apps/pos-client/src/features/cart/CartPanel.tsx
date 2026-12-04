import type { Currency, OrderSummary } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { calculateCartTotals, calculateLineTotals } from "../../lib/tax";
import { cartTotals, useCartStore } from "./cart-store";

type CartPanelProps = {
  currency: Currency;
  heldOrders?: OrderSummary[];
  activeHoldId?: string | null;
  holdPending?: boolean;
  holdError?: string | null;
  onHold?: () => void;
  onResumeHeld?: (orderId: string) => void;
  onDiscardHeld?: (orderId: string) => void;
  onClear?: () => void;
  checkoutDisabled?: boolean;
  checkoutDisabledHint?: string;
  onCheckout?: () => void;
};

export function CartPanel({
  currency,
  heldOrders = [],
  activeHoldId = null,
  holdPending = false,
  holdError = null,
  onHold,
  onResumeHeld,
  onDiscardHeld,
  onClear,
  checkoutDisabled = false,
  checkoutDisabledHint,
  onCheckout,
}: CartPanelProps) {
  const lines = useCartStore((state) => state.lines);
  const increment = useCartStore((state) => state.increment);
  const decrement = useCartStore((state) => state.decrement);
  const remove = useCartStore((state) => state.remove);
  const setDiscount = useCartStore((state) => state.setDiscount);
  const note = useCartStore((state) => state.note);
  const setNote = useCartStore((state) => state.setNote);
  const clear = useCartStore((state) => state.clear);
  const itemCount = cartTotals(lines).itemCount;
  const totals = calculateCartTotals(lines, currency.decimal_places);

  return (
    <aside className="cart-panel" aria-label={strings.pos.cartTitle}>
      <div className="panel-head">
        <div>
          <h2>{strings.pos.cartTitle}</h2>
          <p className="muted">{strings.pos.cartCount(itemCount)}</p>
        </div>
        {lines.length > 0 ? (
          <div className="cart-head-actions">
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

      {lines.length === 0 ? (
        <p className="empty">{strings.pos.emptyCart}</p>
      ) : (
        <ul className="cart-lines">
          {lines.map(({ product, qty, discount }) => (
            <li key={product.id} className="cart-line">
              <div className="cart-line-head">
                <strong>{product.name}</strong>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={strings.pos.remove(product.name)}
                  onClick={() => remove(product.id)}
                >
                  ×
                </button>
              </div>
              <div className="cart-line-meta">
                <span>{formatMoney(product.price, currency)}</span>
                <div className="qty-control">
                  <button
                    type="button"
                    aria-label={strings.pos.qtyDecrease(product.name)}
                    onClick={() => decrement(product.id)}
                  >
                    −
                  </button>
                  <span>{qty}</span>
                  <button
                    type="button"
                    aria-label={strings.pos.qtyIncrease(product.name)}
                    onClick={() => increment(product.id)}
                  >
                    +
                  </button>
                </div>
                <strong>
                  {formatMoney(
                    calculateLineTotals({ product, qty, discount }, currency.decimal_places).total,
                    currency,
                  )}
                </strong>
              </div>
              <div className="discount-control">
                <span>{strings.pos.itemDiscount}</span>
                <input
                  aria-label={`${strings.pos.itemDiscount} ${product.name}`}
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  value={discount}
                  onChange={(event) => setDiscount(product.id, Number(event.target.value))}
                />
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
          rows={2}
          placeholder={strings.pos.orderNotePlaceholder}
        />
      </label>

      <div className="cart-summary">
        <div>
          <span>{strings.pos.itemSubtotal}</span>
          <strong>{formatMoney(totals.subtotal, currency)}</strong>
        </div>
        {totals.discount > 0 ? (
          <div>
            <span>{strings.pos.itemDiscount}</span>
            <strong>-{formatMoney(totals.discount, currency)}</strong>
          </div>
        ) : null}
        <div>
          <span>{strings.pos.itemTax}</span>
          <strong>{formatMoney(totals.tax, currency)}</strong>
        </div>
        <div className="cart-total">
          <span>{strings.pos.itemTotal}</span>
          <strong>{formatMoney(totals.total, currency)}</strong>
        </div>
      </div>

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
