import type { Currency } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { cartTotals, useCartStore } from "./cart-store";

type CartPanelProps = {
  currency: Currency;
};

export function CartPanel({ currency }: CartPanelProps) {
  const lines = useCartStore((state) => state.lines);
  const increment = useCartStore((state) => state.increment);
  const decrement = useCartStore((state) => state.decrement);
  const remove = useCartStore((state) => state.remove);
  const clear = useCartStore((state) => state.clear);
  const totals = cartTotals(lines);

  return (
    <aside className="cart-panel" aria-label={strings.pos.cartTitle}>
      <div className="panel-head">
        <div>
          <h2>{strings.pos.cartTitle}</h2>
          <p className="muted">{strings.pos.cartCount(totals.itemCount)}</p>
        </div>
        {lines.length > 0 ? (
          <button type="button" className="link-button" onClick={clear}>
            {strings.pos.clearCart}
          </button>
        ) : null}
      </div>

      {lines.length === 0 ? (
        <p className="empty">{strings.pos.emptyCart}</p>
      ) : (
        <ul className="cart-lines">
          {lines.map(({ product, qty }) => (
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
                <strong>{formatMoney(product.price * qty, currency)}</strong>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="cart-summary">
        <div>
          <span>{strings.pos.itemSubtotal}</span>
          <strong>{formatMoney(totals.subtotal, currency)}</strong>
        </div>
        <div className="cart-total">
          <span>{strings.pos.itemTotal}</span>
          <strong>{formatMoney(totals.subtotal, currency)}</strong>
        </div>
      </div>

      <button type="button" className="checkout" disabled={lines.length === 0}>
        {strings.pos.checkout}
      </button>
      <p className="muted center">{strings.pos.checkoutHint}</p>
    </aside>
  );
}
