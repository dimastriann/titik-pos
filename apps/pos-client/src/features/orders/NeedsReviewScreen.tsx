import type { Currency, OrderSummary } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type NeedsReviewScreenProps = {
  orders: OrderSummary[];
  currency: Currency;
  retryingIds: string[];
  retryingAll: boolean;
  onOpenOrder: (orderId: string) => void;
  onRetry: (orderId: string) => void;
  onRetryAll: () => void;
};

export function NeedsReviewScreen({
  orders,
  currency,
  retryingIds,
  retryingAll,
  onOpenOrder,
  onRetry,
  onRetryAll,
}: NeedsReviewScreenProps) {
  return (
    <section className="orders-screen">
      <div className="review-head">
        <div>
          <p className="eyebrow">{strings.pos.reviewEyebrow}</p>
          <h1>{strings.pos.reviewTitle}</h1>
          <p className="muted">{strings.pos.reviewHint}</p>
        </div>
        {orders.length > 0 ? (
          <button type="button" className="checkout" onClick={onRetryAll} disabled={retryingAll}>
            {retryingAll ? strings.pos.processing : strings.pos.reviewRetryAll}
          </button>
        ) : null}
      </div>

      {orders.length === 0 ? (
        <p className="empty">{strings.pos.reviewEmpty}</p>
      ) : (
        <div className="review-list">
          {orders.map((order) => (
            <article className="card review-card" key={order.id}>
              <div className="review-card-head">
                <div>
                  <strong>{order.provisional_number}</strong>
                  <span>{order.created_at}</span>
                </div>
                <b>{formatMoney(order.total, currency)}</b>
              </div>
              <p className="muted">{order.line_names || "-"}</p>
              <p className="error-box" role="alert">
                {order.sync_error || strings.pos.reviewNoError}
              </p>
              <div className="review-actions">
                <button type="button" className="link-button" onClick={() => onOpenOrder(order.id)}>
                  {strings.pos.ordersView}
                </button>
                <button
                  type="button"
                  className="checkout"
                  onClick={() => onRetry(order.id)}
                  disabled={retryingIds.includes(order.id)}
                >
                  {retryingIds.includes(order.id)
                    ? strings.pos.processing
                    : strings.pos.reviewRetry}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
