import type { Currency, LocalOrder } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type SyncState = "pending" | "synced" | "review";

type ReceiptDialogProps = {
  order: LocalOrder;
  currency: Currency;
  methodName: string;
  syncState: SyncState;
  onNewSale: () => void;
};

const syncLabel: Record<SyncState, string> = {
  pending: strings.pos.syncPending,
  synced: strings.pos.syncSynced,
  review: strings.pos.syncReview,
};

export function ReceiptDialog({
  order,
  currency,
  methodName,
  syncState,
  onNewSale,
}: ReceiptDialogProps) {
  return (
    <div className="modal-backdrop">
      <section
        className="modal receipt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="receipt-title"
      >
        <div className="receipt-mark">✓</div>
        <h2 id="receipt-title">{strings.pos.receiptTitle}</h2>
        <dl>
          <div>
            <dt>{strings.pos.provisionalNumber}</dt>
            <dd>{order.provisional_number}</dd>
          </div>
          <div>
            <dt>{strings.pos.paymentMethod}</dt>
            <dd>{methodName}</dd>
          </div>
          <div>
            <dt>{strings.pos.itemSubtotal}</dt>
            <dd>{formatMoney(order.subtotal, currency)}</dd>
          </div>
          <div>
            <dt>{strings.pos.itemTax}</dt>
            <dd>{formatMoney(order.tax, currency)}</dd>
          </div>
          <div>
            <dt>{strings.pos.itemTotal}</dt>
            <dd>{formatMoney(order.total, currency)}</dd>
          </div>
          <div>
            <dt>{strings.pos.paid}</dt>
            <dd>{formatMoney(order.tendered, currency)}</dd>
          </div>
          <div>
            <dt>{strings.pos.change}</dt>
            <dd>{formatMoney(order.change, currency)}</dd>
          </div>
          <div>
            <dt>{strings.pos.syncLabel}</dt>
            <dd>{syncLabel[syncState]}</dd>
          </div>
        </dl>
        <button type="button" className="checkout" onClick={onNewSale}>
          {strings.pos.newSale}
        </button>
      </section>
    </div>
  );
}
