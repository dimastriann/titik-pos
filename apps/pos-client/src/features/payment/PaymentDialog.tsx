import { type FormEvent, useState } from "react";

import {
  type CheckoutRequest,
  type Currency,
  checkoutOrder,
  type LocalOrder,
  type PaymentMethod,
} from "../../lib/api";
import { type ApiError, toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { calculateCartTotals, calculateLineTotals } from "../../lib/tax";
import type { CartLine } from "../cart/cart-store";

type PaymentDialogProps = {
  currency: Currency;
  lines: CartLine[];
  paymentMethods: PaymentMethod[];
  onClose: () => void;
  onPaid: (order: LocalOrder, meta: { methodName: string; change: number }) => void;
};

export function PaymentDialog({
  currency,
  lines,
  paymentMethods,
  onClose,
  onPaid,
}: PaymentDialogProps) {
  const totals = calculateCartTotals(lines, currency.decimal_places);
  const defaultMethod =
    paymentMethods.find((method) => method.type === "cash") ?? paymentMethods[0];
  const [methodId, setMethodId] = useState(defaultMethod?.id ?? 0);
  const [cashInput, setCashInput] = useState(
    (totals.total / 10 ** currency.decimal_places).toString(),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const method = paymentMethods.find((item) => item.id === methodId) ?? defaultMethod;
  const isCash = method?.type === "cash";
  const tendered = isCash
    ? Math.round((Number(cashInput) || 0) * 10 ** currency.decimal_places)
    : totals.total;
  const change = tendered - totals.total;
  const insufficientCash = isCash && tendered < totals.total;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!method || insufficientCash) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const request: CheckoutRequest = {
        lines: lines.map(({ product, qty }) => {
          const line = calculateLineTotals({ product, qty }, currency.decimal_places);
          return {
            product_id: product.id,
            name: product.name,
            qty,
            unit_price: product.price,
            tax_ids: product.tax_ids,
            subtotal: line.subtotal,
            tax: line.tax,
            total: line.total,
          };
        }),
        payments: [
          {
            payment_method_id: method.id,
            method: isCash ? "cash" : "bank",
            amount: totals.total,
            reference: null,
          },
        ],
        subtotal: totals.subtotal,
        tax: totals.tax,
        total: totals.total,
        tendered,
      };
      const order = await checkoutOrder(request);
      onPaid(order, { methodName: method.name, change });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="payment-title">
        <div className="modal-head">
          <h2 id="payment-title">{strings.pos.paymentTitle}</h2>
          <button
            type="button"
            className="icon-button"
            aria-label={strings.pos.close}
            onClick={onClose}
            disabled={submitting}
          >
            ×
          </button>
        </div>

        <div className="payment-total">
          <span>{strings.pos.itemTotal}</span>
          <strong>{formatMoney(totals.total, currency)}</strong>
        </div>

        {!method ? (
          <p className="error-box" role="alert">
            Metode pembayaran belum tersedia.
          </p>
        ) : (
          <form className="payment-form" onSubmit={submit}>
            <label htmlFor="payment-method">{strings.pos.paymentMethod}</label>
            <select
              id="payment-method"
              value={method.id}
              onChange={(event) => setMethodId(Number(event.target.value))}
              disabled={submitting}
            >
              {paymentMethods.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>

            {isCash ? (
              <>
                <label htmlFor="cash-received">{strings.pos.cashReceived}</label>
                <input
                  id="cash-received"
                  type="number"
                  min="0"
                  step="0.01"
                  value={cashInput}
                  onChange={(event) => setCashInput(event.target.value)}
                  disabled={submitting}
                />
                <div className="payment-change">
                  <span>{strings.pos.change}</span>
                  <strong>{formatMoney(Math.max(change, 0), currency)}</strong>
                </div>
              </>
            ) : null}

            {error ? (
              <p className="error-box" role="alert">
                {error.message} <code>{error.code}</code>
              </p>
            ) : null}
            {insufficientCash && !error ? (
              <p className="error-box" role="alert">
                {strings.pos.insufficientCash}
              </p>
            ) : null}

            <button type="submit" className="checkout" disabled={submitting || insufficientCash}>
              {submitting ? strings.pos.processing : strings.pos.pay}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
