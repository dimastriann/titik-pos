import { useState } from "react";

import type { Currency } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { calculateCartTotals, MAX_CASHIER_ORDER_DISCOUNT } from "../../lib/tax";
import type { CartLine } from "./cart-store";

type OrderDiscountDialogProps = {
  currency: Currency;
  lines: CartLine[];
  orderDiscount: number;
  orderDiscountReason: string;
  canApprove: boolean;
  onApply: (discount: number, reason: string) => void;
  onClose: () => void;
};

const reasons = ["promo", "member", "manual", "compensation"] as const;

function reasonLabel(reason: string): string {
  switch (reason) {
    case "member":
      return strings.pos.orderDiscountMember;
    case "manual":
      return strings.pos.orderDiscountManual;
    case "compensation":
      return strings.pos.orderDiscountCompensation;
    default:
      return strings.pos.orderDiscountPromo;
  }
}

export function OrderDiscountDialog({
  currency,
  lines,
  orderDiscount,
  orderDiscountReason,
  canApprove,
  onApply,
  onClose,
}: OrderDiscountDialogProps) {
  const [value, setValue] = useState(orderDiscount > 0 ? orderDiscount.toString() : "0");
  const [reason, setReason] = useState(orderDiscountReason || "promo");
  const discount = Math.min(Math.max(Number(value) || 0, 0), 100);
  const needsApproval = discount > MAX_CASHIER_ORDER_DISCOUNT && !canApprove;
  const totals = calculateCartTotals(lines, currency.decimal_places, discount);
  const subtotalBeforeOrderDiscount = totals.subtotal + totals.orderDiscountBase;

  return (
    <div className="modal-backdrop">
      <div
        className="modal discount-dialog"
        role="dialog"
        aria-label={strings.pos.orderDiscountTitle}
      >
        <div className="modal-head">
          <div>
            <h2>{strings.pos.orderDiscountTitle}</h2>
            <small>{strings.pos.orderDiscountHint}</small>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={strings.pos.closeDialog}
            onClick={onClose}
          >
            X
          </button>
        </div>

        <div className="discount-body">
          <div className="discount-main">
            <div className="discount-input-row">
              <label className="input-field">
                <span>{strings.pos.orderDiscountValue}</span>
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
              <div className="discount-quick">
                {[5, 10, 15, 20].map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    className={discount === quick ? "active" : ""}
                    onClick={() => setValue(String(quick))}
                  >
                    {quick}%
                  </button>
                ))}
              </div>
            </div>

            <div className="section-title">{strings.pos.orderDiscountReason}</div>
            <div className="discount-reasons">
              {reasons.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={reason === item ? "active" : ""}
                  onClick={() => setReason(item)}
                >
                  {reasonLabel(item)}
                </button>
              ))}
            </div>

            <p className={needsApproval ? "discount-warning" : "discount-note"}>
              {needsApproval
                ? strings.pos.orderDiscountMax
                : canApprove
                  ? strings.pos.orderDiscountManager
                  : strings.pos.orderDiscountApproval(MAX_CASHIER_ORDER_DISCOUNT)}
            </p>
          </div>

          <div className="discount-summary">
            <div className="section-title">{strings.pos.orderDiscountSummary}</div>
            <div className="row">
              <span>{strings.pos.itemSubtotal}</span>
              <b>{formatMoney(subtotalBeforeOrderDiscount, currency)}</b>
            </div>
            {discount > 0 ? (
              <div className="row">
                <span>
                  {strings.pos.orderDiscount} {discount}%
                </span>
                <b className="danger">-{formatMoney(totals.orderDiscountBase, currency)}</b>
              </div>
            ) : null}
            <div className="row">
              <span>{strings.pos.itemTax}</span>
              <b>{formatMoney(totals.tax, currency)}</b>
            </div>
            <div className="row total">
              <span>{strings.pos.itemTotal}</span>
              <b>{formatMoney(totals.total, currency)}</b>
            </div>
          </div>
        </div>

        <div className="modal-foot discount-foot">
          {orderDiscount > 0 ? (
            <button type="button" className="link-button danger" onClick={() => onApply(0, "")}>
              {strings.pos.orderDiscountRemove}
            </button>
          ) : null}
          <span className="spacer" />
          <button type="button" className="btn" onClick={onClose}>
            {strings.pos.cancel}
          </button>
          <button
            type="button"
            className="checkout"
            disabled={needsApproval}
            onClick={() => onApply(discount, reason)}
          >
            {strings.pos.orderDiscountApply}
          </button>
        </div>
      </div>
    </div>
  );
}
