import { useState } from "react";

import type { Currency } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { calculateCartTotals, MAX_CASHIER_ORDER_DISCOUNT, type OrderDiscount } from "../../lib/tax";
import type { CartLine } from "./cart-store";

type OrderDiscountDialogProps = {
  currency: Currency;
  lines: CartLine[];
  orderDiscountType: "percent" | "amount";
  orderDiscountValue: number;
  orderDiscountReason: string;
  canApprove: boolean;
  onApply: (type: "percent" | "amount", value: number, reason: string) => void;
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
  orderDiscountType,
  orderDiscountValue,
  orderDiscountReason,
  canApprove,
  onApply,
  onClose,
}: OrderDiscountDialogProps) {
  const factor = 10 ** currency.decimal_places;
  const initialValue =
    orderDiscountType === "amount"
      ? (orderDiscountValue / factor).toString()
      : orderDiscountValue.toString();
  const [type, setType] = useState<"percent" | "amount">(orderDiscountType);
  const [value, setValue] = useState(orderDiscountValue > 0 ? initialValue : "0");
  const [reason, setReason] = useState(orderDiscountReason || "promo");

  const numericValue = Math.max(Number(value) || 0, 0);
  const discount: OrderDiscount = {
    type,
    value: type === "percent" ? Math.min(numericValue, 100) : Math.round(numericValue * factor),
  };
  const baseTotals = calculateCartTotals(lines, currency.decimal_places);
  const totals = calculateCartTotals(lines, currency.decimal_places, discount);
  const subtotalBeforeDiscounts = baseTotals.subtotal + baseTotals.discount;
  const effectivePercent =
    type === "percent"
      ? discount.value
      : subtotalBeforeDiscounts > 0
        ? (totals.orderDiscountBase / subtotalBeforeDiscounts) * 100
        : 0;
  const needsApproval = effectivePercent > MAX_CASHIER_ORDER_DISCOUNT && !canApprove;
  const amountTooHigh = type === "amount" && discount.value > subtotalBeforeDiscounts;
  const quickValues =
    type === "percent"
      ? [5, 10, 15, 20].map((amount) => ({ amount, label: `${amount}%` }))
      : [5000, 10000, 20000, 50000].map((amount) => ({
          amount,
          label: formatMoney(amount * factor, currency),
        }));

  const switchType = (nextType: "percent" | "amount") => {
    setType(nextType);
    setValue("0");
  };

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
            <div className="discount-type-tabs">
              <button
                type="button"
                className={type === "percent" ? "active" : ""}
                onClick={() => switchType("percent")}
              >
                {strings.pos.orderDiscountPercent}
              </button>
              <button
                type="button"
                className={type === "amount" ? "active" : ""}
                onClick={() => switchType("amount")}
              >
                {strings.pos.orderDiscountAmount}
              </button>
            </div>

            <div className="discount-input-row">
              <label className="input-field">
                <span>
                  {type === "percent"
                    ? strings.pos.orderDiscountValue
                    : strings.pos.orderDiscountAmountValue}
                </span>
                <input
                  type="number"
                  min="0"
                  max={type === "percent" ? "100" : undefined}
                  step={type === "percent" ? "0.1" : "1"}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                />
              </label>
              <div className="discount-quick">
                {quickValues.map((quick) => (
                  <button
                    key={quick.amount}
                    type="button"
                    className={numericValue === quick.amount ? "active" : ""}
                    onClick={() => setValue(String(quick.amount))}
                  >
                    {quick.label}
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

            <p className={needsApproval || amountTooHigh ? "discount-warning" : "discount-note"}>
              {amountTooHigh
                ? strings.pos.orderDiscountAmountTooHigh
                : needsApproval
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
              <b>{formatMoney(subtotalBeforeDiscounts, currency)}</b>
            </div>
            {discount.value > 0 ? (
              <div className="row">
                <span>
                  {strings.pos.orderDiscount}{" "}
                  {type === "percent"
                    ? `${discount.value}%`
                    : formatMoney(discount.value, currency)}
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
          {orderDiscountValue > 0 ? (
            <button
              type="button"
              className="link-button danger"
              onClick={() => onApply("percent", 0, "")}
            >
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
            disabled={needsApproval || amountTooHigh}
            onClick={() => onApply(type, discount.value, reason)}
          >
            {strings.pos.orderDiscountApply}
          </button>
        </div>
      </div>
    </div>
  );
}
