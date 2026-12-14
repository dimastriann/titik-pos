import { useCallback, useEffect, useRef, useState } from "react";

import { Numpad } from "../../components/Numpad";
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
import {
  applyOrderDiscount,
  calculateCartTotals,
  calculateLineTotals,
  type OrderDiscount,
} from "../../lib/tax";
import type { CartLine } from "../cart/cart-store";

type PaymentDialogProps = {
  currency: Currency;
  lines: CartLine[];
  note: string;
  customerId?: number | null;
  paymentMethods: PaymentMethod[];
  holdOrderId?: string | null;
  orderDiscount?: OrderDiscount | null;
  orderDiscountReason?: string;
  onClose: () => void;
  onPaid: (order: LocalOrder, meta: { methodName: string; change: number }) => void;
};

type PaymentRow = {
  key: number;
  methodId: number;
  amount: number;
  reference: string;
};

const methodIcon: Record<PaymentMethod["type"], string> = {
  cash: "Rp",
  bank: "QR",
  pay_later: "PL",
  online: "ON",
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
  note,
  customerId = null,
  paymentMethods,
  holdOrderId = null,
  orderDiscount = null,
  orderDiscountReason = "",
  onClose,
  onPaid,
}: PaymentDialogProps) {
  const factor = 10 ** currency.decimal_places;
  const discountedLines = applyOrderDiscount(lines, orderDiscount);
  const baseTotals = calculateCartTotals(lines, currency.decimal_places);
  const totals = calculateCartTotals(lines, currency.decimal_places, orderDiscount);
  const defaultMethod =
    paymentMethods.find((method) => method.type === "cash") ?? paymentMethods[0];
  const toInput = useCallback((amount: number) => (amount / factor).toString(), [factor]);
  const fromInput = (value: string) => Math.round((Number(value) || 0) * factor);

  const [rows, setRows] = useState<PaymentRow[]>(() => [
    { key: 1, methodId: defaultMethod?.id ?? 0, amount: totals.total, reference: "" },
  ]);
  const [activeKey, setActiveKey] = useState(1);
  const [input, setInput] = useState(toInput(totals.total));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const nextKey = useRef(2);
  const lastActiveKey = useRef(1);

  useEffect(() => {
    if (lastActiveKey.current === activeKey) {
      return;
    }
    lastActiveKey.current = activeKey;
    const row = rows.find((item) => item.key === activeKey);
    if (row) {
      setInput(toInput(row.amount));
    }
  }, [activeKey, rows, toInput]);

  const methodFor = (row: PaymentRow) =>
    paymentMethods.find((method) => method.id === row.methodId);
  const activeRow = rows.find((row) => row.key === activeKey) ?? rows[0];
  const activeMethod = methodFor(activeRow);
  const isCash = activeMethod?.type === "cash";
  const nonCashTotal = rows
    .filter((row) => methodFor(row)?.type !== "cash")
    .reduce((sum, row) => sum + row.amount, 0);
  const cashDue = Math.max(totals.total - nonCashTotal, 0);
  const cashTendered = rows
    .filter((row) => methodFor(row)?.type === "cash")
    .reduce((sum, row) => sum + row.amount, 0);
  const paidTotal = rows.reduce((sum, row) => sum + row.amount, 0);
  const allocatedTotal = nonCashTotal + Math.min(cashTendered, cashDue);
  const change = Math.max(paidTotal - totals.total, 0);
  const remaining = totals.total - allocatedTotal;
  const shortage = remaining > 0;
  const overNonCash = nonCashTotal > totals.total;
  const itemCount = lines.reduce((count, line) => count + line.qty, 0);
  const canSubmit =
    !submitting &&
    rows.length > 0 &&
    !shortage &&
    !overNonCash &&
    rows.every((row) => methodFor(row) && row.amount > 0);

  const setActive = (row: PaymentRow) => {
    setActiveKey(row.key);
    setInput(toInput(row.amount));
    setNotice(null);
  };

  const updateAmount = (value: string) => {
    setInput(value);
    const amount = fromInput(value);
    setRows((current) => current.map((row) => (row.key === activeKey ? { ...row, amount } : row)));
  };

  const updateReference = (value: string) => {
    setRows((current) =>
      current.map((row) => (row.key === activeKey ? { ...row, reference: value } : row)),
    );
  };

  const chooseMethod = (method: PaymentMethod) => {
    const existing = rows.find((row) => row.methodId === method.id);
    if (existing) {
      setActive(existing);
      return;
    }
    if (method.type === "cash" && rows.some((row) => methodFor(row)?.type === "cash")) {
      setNotice(strings.pos.paymentCashExists);
      return;
    }
    const key = nextKey.current;
    nextKey.current += 1;
    const row = { key, methodId: method.id, amount: Math.max(remaining, 0), reference: "" };
    setRows((current) => [...current, row]);
    setActive(row);
  };

  const removeRow = (key: number) => {
    if (rows.length === 1) {
      return;
    }
    const next = rows.filter((row) => row.key !== key);
    setRows(next);
    if (activeKey === key && next[0]) {
      setActive(next[0]);
    }
    setNotice(null);
  };

  const setExact = () => {
    const target = isCash ? cashDue : Math.max(totals.total - nonCashTotal, 0);
    updateAmount(toInput(target));
  };

  const submit = async () => {
    if (!canSubmit) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const payments = rows
        .map((row) => {
          const method = methodFor(row);
          if (!method) {
            return null;
          }
          return {
            payment_method_id: method.id,
            method: method.type,
            amount: method.type === "cash" ? Math.min(row.amount, cashDue) : row.amount,
            reference: row.reference.trim() || null,
          };
        })
        .filter((payment): payment is NonNullable<typeof payment> => payment !== null)
        .filter((payment) => payment.amount > 0);

      const request: CheckoutRequest = {
        lines: discountedLines.map(({ product, qty, discount }) => {
          const effectiveDiscount = discount ?? 0;
          const line = calculateLineTotals(
            { product, qty, discount: effectiveDiscount },
            currency.decimal_places,
          );
          return {
            product_id: product.id,
            name: product.name,
            qty,
            unit_price: product.price,
            tax_ids: product.tax_ids,
            discount: effectiveDiscount,
            subtotal: line.subtotal,
            tax: line.tax,
            total: line.total,
          };
        }),
        payments,
        subtotal: totals.subtotal,
        discount: totals.discount,
        tax: totals.tax,
        total: totals.total,
        tendered: paidTotal,
        note,
        customer_id: customerId,
        order_discount: orderDiscount
          ? {
              type: orderDiscount.type,
              value: orderDiscount.value,
              reason: orderDiscountReason,
              coupon_code: orderDiscountReason.startsWith("coupon:")
                ? orderDiscountReason.slice("coupon:".length)
                : null,
            }
          : null,
      };
      const methodName = rows
        .map((row) => methodFor(row)?.name)
        .filter((name): name is string => Boolean(name))
        .join(" + ");
      const order = await checkoutOrder(request, holdOrderId);
      onPaid(order, { methodName, change });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const singleCashShort = rows.length === 1 && isCash && shortage;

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
                  className={`method ${item.id === activeMethod?.id ? "active" : ""}`}
                  onClick={() => chooseMethod(item)}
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
              {strings.pos.paymentSplit}
            </div>
            <div className="payment-rows">
              {rows.map((row) => {
                const method = methodFor(row);
                return (
                  <div
                    key={row.key}
                    className={`payment-row ${row.key === activeKey ? "active" : ""}`}
                  >
                    <button
                      type="button"
                      className="payment-row-select"
                      onClick={() => setActive(row)}
                      disabled={submitting}
                    >
                      <b>{method?.name ?? "-"}</b>
                      <span>{formatMoney(row.amount, currency)}</span>
                    </button>
                    {rows.length > 1 ? (
                      <button
                        type="button"
                        className="payment-row-remove"
                        aria-label={`${strings.pos.paymentRemove} ${method?.name ?? ""}`}
                        onClick={() => removeRow(row.key)}
                        disabled={submitting}
                      >
                        {strings.pos.paymentRemove}
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <p className="muted">{strings.pos.paymentSplitHint}</p>

            <div className="section-title" style={{ marginTop: 18 }}>
              Rincian Pesanan
            </div>
            {discountedLines.map(({ product, qty, discount }) => {
              const effectiveDiscount = discount ?? 0;
              return (
                <div key={product.id} className="mini-line">
                  <span>
                    {product.name} A- {qty}
                    {effectiveDiscount > 0 ? ` (-${effectiveDiscount.toFixed(1)}%)` : ""}
                  </span>
                  <b>
                    {formatMoney(
                      calculateLineTotals(
                        { product, qty, discount: effectiveDiscount },
                        currency.decimal_places,
                      ).subtotal,
                      currency,
                    )}
                  </b>
                </div>
              );
            })}
            <div className="mini-line">
              <span>{strings.pos.itemTax}</span>
              <b>{formatMoney(totals.tax, currency)}</b>
            </div>
          </section>

          <section className="pay-card numpad">
            <div className="section-title">
              {isCash ? strings.pos.cashReceived : strings.pos.paymentAmount}
            </div>
            <div className="cash-display">
              <span>{isCash ? "Diterima" : strings.pos.paymentAmount}</span>
              <input
                aria-label={
                  isCash
                    ? strings.pos.cashReceived
                    : `${strings.pos.paymentAmount} ${activeMethod?.name ?? ""}`
                }
                className="cash-input"
                type="number"
                min="0"
                step="0.01"
                value={input}
                onChange={(event) => updateAmount(event.target.value)}
                disabled={submitting}
              />
            </div>
            {!isCash ? (
              <label className="input-field">
                <span>{strings.pos.paymentReference}</span>
                <input
                  value={activeRow.reference}
                  onChange={(event) => updateReference(event.target.value)}
                  placeholder={strings.pos.paymentReferenceHint}
                  disabled={submitting}
                />
              </label>
            ) : null}
            <Numpad value={input} onChange={updateAmount} disabled={submitting} />
            <div className="quick">
              <button type="button" onClick={setExact} disabled={submitting}>
                {isCash ? "Uang pas" : "Pas"}
              </button>
              {[100000, 150000, 200000].map((amount) => (
                <button
                  key={amount}
                  type="button"
                  onClick={() => updateAmount(amount.toString())}
                  disabled={submitting}
                >
                  {amount.toLocaleString("id-ID")}
                </button>
              ))}
            </div>
            <div className="payment-remaining">
              <span>{strings.pos.paymentRemaining}</span>
              <b>{formatMoney(Math.max(remaining, 0), currency)}</b>
            </div>
            {cashRowsPresent(rows, methodFor) || change > 0 ? (
              <div className="change">
                <div>
                  <small>{strings.pos.change}</small>
                  <b>{formatMoney(change, currency)}</b>
                </div>
                <span>Rp</span>
              </div>
            ) : null}

            {notice ? (
              <p className="error-box" role="alert">
                {notice}
              </p>
            ) : null}
            {error ? (
              <p className="error-box" role="alert">
                {error.message} <code>{error.code}</code>
              </p>
            ) : null}
            {singleCashShort && !error ? (
              <p className="error-box" role="alert">
                {strings.pos.insufficientCash}
              </p>
            ) : null}
            {shortage && !singleCashShort && !error ? (
              <p className="error-box" role="alert">
                {strings.pos.paymentShort}
              </p>
            ) : null}
            {overNonCash && !error ? (
              <p className="error-box" role="alert">
                {strings.pos.paymentOver}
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
          {discountedLines.map(({ product, qty, discount }) => {
            const effectiveDiscount = discount ?? 0;
            return (
              <div key={product.id} className="pay-line">
                <span>
                  <b>{product.name}</b>
                  <small>
                    A- {qty}
                    {effectiveDiscount > 0 ? ` A? -${effectiveDiscount.toFixed(1)}%` : ""}
                  </small>
                </span>
                <strong>
                  {formatMoney(
                    calculateLineTotals(
                      { product, qty, discount: effectiveDiscount },
                      currency.decimal_places,
                    ).total,
                    currency,
                  )}
                </strong>
              </div>
            );
          })}
        </div>
        <div className="pay-foot">
          <div className="row">
            <span>{strings.pos.itemSubtotal}</span>
            <b>{formatMoney(baseTotals.subtotal + baseTotals.discount, currency)}</b>
          </div>
          {baseTotals.discount > 0 ? (
            <div className="row">
              <span>{strings.pos.itemDiscount}</span>
              <b>-{formatMoney(baseTotals.discount, currency)}</b>
            </div>
          ) : null}
          {orderDiscount ? (
            <div className="row">
              <span>
                {strings.pos.orderDiscount}{" "}
                {orderDiscount.type === "percent"
                  ? `${orderDiscount.value}%`
                  : formatMoney(orderDiscount.value, currency)}
              </span>
              <b>-{formatMoney(totals.orderDiscountBase, currency)}</b>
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
          <div className="payment-change">
            <span>{strings.pos.paymentSplit}</span>
            <strong>{formatMoney(paidTotal, currency)}</strong>
          </div>
          <div className="actions">
            <button type="button" className="link-button" onClick={onClose} disabled={submitting}>
              Kembali
            </button>
            <button type="button" className="checkout" onClick={submit} disabled={!canSubmit}>
              {submitting ? strings.pos.processing : strings.pos.pay}
            </button>
          </div>
          <p className="muted center">Pembayaran tersimpan lokal & disinkronkan otomatis</p>
        </div>
      </aside>
    </main>
  );
}

function cashRowsPresent(
  rows: PaymentRow[],
  methodFor: (row: PaymentRow) => PaymentMethod | undefined,
): boolean {
  return rows.some((row) => methodFor(row)?.type === "cash");
}
