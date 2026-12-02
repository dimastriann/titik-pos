import { useState } from "react";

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
  holdOrderId?: string | null;
  onClose: () => void;
  onPaid: (order: LocalOrder, meta: { methodName: string; change: number }) => void;
};

const methodIcon: Record<PaymentMethod["type"], string> = {
  cash: "💵",
  bank: "💳",
  pay_later: "🏦",
  online: "▦",
};

const methodCaption: Record<PaymentMethod["type"], string> = {
  cash: "Cash",
  bank: "Debit & kredit",
  pay_later: "Bayar nanti",
  online: "Online",
};

export function PaymentDialog({
  currency,
  lines,
  paymentMethods,
  holdOrderId = null,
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
  const itemCount = lines.reduce((count, line) => count + line.qty, 0);

  const append = (value: string) => {
    setCashInput((current) => {
      if (value === "back") {
        return current.slice(0, -1) || "0";
      }
      if (current === "0") {
        return value === "00" ? "0" : value;
      }
      return `${current}${value}`;
    });
  };

  const setExact = () => {
    setCashInput((totals.total / 10 ** currency.decimal_places).toString());
  };

  const submit = async () => {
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
      const order = await checkoutOrder(request, holdOrderId);
      onPaid(order, { methodName: method.name, change });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="pay-layout">
      <section className="pay-main">
        <div className="pay-head">
          <div>
            <small>{strings.pos.paymentTitle}</small>
            <div className="amount">{formatMoney(totals.total, currency)}</div>
          </div>
          <span className="pill warn">
            <i />
            {itemCount} item
          </span>
        </div>

        <div className="pay-grid">
          <section className="pay-card methods">
            <div className="section-title">{strings.pos.paymentMethod}</div>
            <div className="method-grid">
              {paymentMethods.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`method ${item.id === method?.id ? "active" : ""}`}
                  onClick={() => setMethodId(item.id)}
                  disabled={submitting}
                >
                  <span className="ico">{methodIcon[item.type]}</span>
                  <span>
                    <b>{item.name}</b>
                    <small>{methodCaption[item.type]}</small>
                  </span>
                </button>
              ))}
            </div>

            <div className="section-title" style={{ marginTop: 18 }}>
              Rincian Pesanan
            </div>
            {lines.map(({ product, qty }) => (
              <div key={product.id} className="mini-line">
                <span>
                  {product.name} × {qty}
                </span>
                <b>
                  {formatMoney(
                    calculateLineTotals({ product, qty }, currency.decimal_places).subtotal,
                    currency,
                  )}
                </b>
              </div>
            ))}
            <div className="mini-line">
              <span>{strings.pos.itemTax}</span>
              <b>{formatMoney(totals.tax, currency)}</b>
            </div>
          </section>

          <section className="pay-card numpad">
            <div className="section-title">
              {isCash ? strings.pos.cashReceived : strings.pos.paymentMethod}
            </div>
            {isCash ? (
              <>
                <div className="cash-display">
                  <span>Diterima</span>
                  <input
                    aria-label={strings.pos.cashReceived}
                    className="cash-input"
                    type="number"
                    min="0"
                    step="0.01"
                    value={cashInput}
                    onChange={(event) => setCashInput(event.target.value)}
                    disabled={submitting}
                  />
                </div>
                <div className="keys">
                  {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="key"
                      onClick={() => append(key)}
                      disabled={submitting}
                    >
                      {key}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="key"
                    onClick={() => append("00")}
                    disabled={submitting}
                  >
                    00
                  </button>
                  <button
                    type="button"
                    className="key"
                    onClick={() => append("0")}
                    disabled={submitting}
                  >
                    0
                  </button>
                  <button
                    type="button"
                    className="key"
                    onClick={() => append("back")}
                    disabled={submitting}
                  >
                    ⌫
                  </button>
                </div>
                <div className="quick">
                  <button type="button" onClick={setExact}>
                    Uang pas
                  </button>
                  {[100000, 150000, 200000].map((amount) => (
                    <button
                      key={amount}
                      type="button"
                      onClick={() => setCashInput(amount.toString())}
                    >
                      {amount.toLocaleString("id-ID")}
                    </button>
                  ))}
                </div>
                <div className="change">
                  <div>
                    <small>{strings.pos.change}</small>
                    <b>{formatMoney(Math.max(change, 0), currency)}</b>
                  </div>
                  <span>✓</span>
                </div>
              </>
            ) : (
              <div className="cash-display">
                <span>{strings.pos.paid}</span>
                <b>{formatMoney(totals.total, currency)}</b>
              </div>
            )}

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
          </section>
        </div>
      </section>

      <aside className="pay-cart">
        <div className="cart-head">
          <div>
            <h3>{strings.pos.cartTitle}</h3>
            <small>{strings.pos.cartCount(itemCount)}</small>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label={strings.pos.closeDialog}
            onClick={onClose}
            disabled={submitting}
          >
            ×
          </button>
        </div>
        <div className="pay-lines">
          {lines.map(({ product, qty }) => (
            <div key={product.id} className="pay-line">
              <span>
                <b>{product.name}</b>
                <small>× {qty}</small>
              </span>
              <strong>
                {formatMoney(
                  calculateLineTotals({ product, qty }, currency.decimal_places).total,
                  currency,
                )}
              </strong>
            </div>
          ))}
        </div>
        <div className="pay-foot">
          <div className="row">
            <span>{strings.pos.itemSubtotal}</span>
            <b>{formatMoney(totals.subtotal, currency)}</b>
          </div>
          <div className="row">
            <span>{strings.pos.itemTax}</span>
            <b>{formatMoney(totals.tax, currency)}</b>
          </div>
          <div className="row total">
            <span>{strings.pos.itemTotal}</span>
            <b>{formatMoney(totals.total, currency)}</b>
          </div>
          {isCash ? null : (
            <div className="payment-change">
              <span>{strings.pos.paid}</span>
              <strong>{formatMoney(totals.total, currency)}</strong>
            </div>
          )}
          <div className="actions">
            <button type="button" className="link-button" onClick={onClose} disabled={submitting}>
              Kembali
            </button>
            <button
              type="button"
              className="checkout"
              onClick={submit}
              disabled={submitting || insufficientCash || !method}
            >
              {submitting ? strings.pos.processing : strings.pos.pay}
            </button>
          </div>
          <p className="muted center">Pembayaran tersimpan lokal & disinkronkan otomatis</p>
        </div>
      </aside>
    </main>
  );
}
