import { type FormEvent, useEffect, useMemo, useState } from "react";

import {
  type Currency,
  closeShift,
  openShift,
  type ShiftClosingCount,
  type ShiftClosingData,
  type ShiftSession,
} from "../../lib/api";
import { type ApiError, toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type CloseMethod = {
  id: number;
  name: string;
  type: string;
  sales: number;
  suggested: number;
};

type ShiftDialogProps = {
  mode: "open" | "close";
  currency: Currency;
  session: ShiftSession | null;
  closing?: ShiftClosingData | null;
  previousClosingBalance?: number;
  outletName: string;
  cashierName: string;
  deviceName: string;
  pendingCount?: number;
  onClose: () => void;
  onSuccess: () => void;
};

export function ShiftDialog({
  mode,
  currency,
  session,
  closing = null,
  previousClosingBalance = 0,
  outletName,
  cashierName,
  deviceName,
  pendingCount = 0,
  onClose,
  onSuccess,
}: ShiftDialogProps) {
  const isOpen = mode === "open";
  const factor = 10 ** currency.decimal_places;
  const openDefault = session?.opening_balance ?? previousClosingBalance;
  const [amount, setAmount] = useState(
    isOpen && openDefault > 0 ? (openDefault / factor).toString() : "0",
  );
  const [amounts, setAmounts] = useState<Record<number, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const closeMethods = useMemo<CloseMethod[]>(() => {
    if (isOpen || !closing?.cash) {
      return [];
    }
    return [
      {
        id: closing.cash.payment_method_id,
        name: closing.cash.name,
        type: "cash",
        sales: closing.cash.sales,
        suggested: closing.cash.suggested,
      },
      ...closing.methods.map((method) => ({
        id: method.payment_method_id,
        name: method.name,
        type: method.type,
        sales: method.sales,
        suggested: method.suggested,
      })),
    ];
  }, [isOpen, closing]);
  const methodIds = closeMethods.map((method) => method.id).join(",");
  const cashMoves = closing?.cash?.moves ?? [];
  const cashMovesTotal = closing?.cash?.moves_total ?? 0;
  const cashMovesSign = cashMovesTotal < 0 ? "−" : "+";
  const cashMovesAbsolute = Math.abs(cashMovesTotal);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setAmount(openDefault > 0 ? (openDefault / factor).toString() : "0");
  }, [isOpen, openDefault, factor]);

  useEffect(() => {
    if (isOpen || !methodIds) {
      return;
    }
    setAmounts((current) => {
      const next = { ...current };
      for (const method of closeMethods) {
        if (next[method.id] === undefined) {
          next[method.id] = (method.suggested / factor).toString();
        }
      }
      return next;
    });
  }, [isOpen, methodIds, closeMethods, factor]);

  const countedFor = (id: number) => Math.round((Number(amounts[id]) || 0) * factor);
  const fallbackCounted = Math.round((Number(amount) || 0) * factor);
  const totalCounted = closeMethods.length
    ? closeMethods.reduce((sum, method) => sum + countedFor(method.id), 0)
    : fallbackCounted;
  const totalSuggested = closeMethods.length
    ? closeMethods.reduce((sum, method) => sum + method.suggested, 0)
    : (session?.suggested_cash ?? 0);
  const difference = totalCounted - totalSuggested;
  const openingBalance = session?.opening_balance ?? previousClosingBalance;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (isOpen) {
        await openShift(fallbackCounted);
      } else if (closeMethods.length > 0) {
        const counted: ShiftClosingCount[] = closeMethods.map((method) => ({
          payment_method_id: method.id,
          amount: countedFor(method.id),
        }));
        const cash = counted.find(
          (item) => item.payment_method_id === closing?.cash.payment_method_id,
        );
        await closeShift(cash?.amount ?? 0, counted);
      } else {
        await closeShift(fallbackCounted);
      }
      onSuccess();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="shift-screen">
      <form className="shift-card" onSubmit={submit}>
        <div className="sc-head">
          <small>
            {isOpen ? "Buka Shift" : "Tutup Shift"} · {deviceName}
          </small>
          <h2>{isOpen ? "Mulai Sesi Kasir" : "Rekonsiliasi Kas"}</h2>
          <p>
            {outletName} · {cashierName}
            {session ? ` · ${session.name}` : ""}
          </p>
        </div>

        <div className="sc-body">
          <div className="kv">
            <span>Outlet</span>
            <b>{outletName}</b>
          </div>
          <div className="kv">
            <span>Perangkat</span>
            <b>{deviceName}</b>
          </div>
          <div className="kv">
            <span>Kasir</span>
            <b>{cashierName}</b>
          </div>
          <div className="kv">
            <span>Kas awal</span>
            <b>{formatMoney(openingBalance, currency)}</b>
          </div>

          {!isOpen && closing ? (
            <div className="kv">
              <span>{strings.pos.shiftOrders}</span>
              <b>
                {closing.order_count} · {formatMoney(closing.order_amount, currency)}
              </b>
            </div>
          ) : null}

          {isOpen ? (
            <label className="input-field" htmlFor="shift-amount">
              <span>{strings.pos.shiftOpeningBalance}</span>
              <input
                id="shift-amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                disabled={submitting}
              />
            </label>
          ) : closeMethods.length > 0 ? (
            <div className="shift-methods">
              {closeMethods.map((method) => {
                const methodDifference = countedFor(method.id) - method.suggested;
                return (
                  <div className="shift-method" key={method.id}>
                    <div className="shift-method-head">
                      <b>{method.name}</b>
                      <span>
                        {strings.pos.shiftSales} {formatMoney(method.sales, currency)} |{" "}
                        {strings.pos.shiftSuggested} {formatMoney(method.suggested, currency)}
                      </span>
                    </div>
                    {method.type === "cash" ? (
                      <small className="shift-formula">
                        {formatMoney(openingBalance, currency)} +{" "}
                        {formatMoney(method.sales, currency)} {cashMovesSign}{" "}
                        {formatMoney(cashMovesAbsolute, currency)} ={" "}
                        {formatMoney(method.suggested, currency)}
                      </small>
                    ) : null}
                    <div className="shift-method-entry">
                      <input
                        aria-label={`${strings.pos.shiftCountedCash} ${method.name}`}
                        type="number"
                        min="0"
                        step="0.01"
                        value={amounts[method.id] ?? "0"}
                        onChange={(event) =>
                          setAmounts((current) => ({
                            ...current,
                            [method.id]: event.target.value,
                          }))
                        }
                        disabled={submitting}
                      />
                      <small className={methodDifference === 0 ? "ok" : "danger"}>
                        {strings.pos.shiftDifference}: {formatMoney(methodDifference, currency)}
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              {session?.cash_sales != null && session.cash_sales > 0 ? (
                <div className="kv">
                  <span>{strings.pos.shiftCashSales}</span>
                  <b>{formatMoney(session.cash_sales, currency)}</b>
                </div>
              ) : null}
              {session?.suggested_cash != null && session.suggested_cash > 0 ? (
                <div className="kv">
                  <span>{strings.pos.shiftSuggestedCash}</span>
                  <b>{formatMoney(session.suggested_cash, currency)}</b>
                </div>
              ) : null}
              <label className="input-field" htmlFor="shift-amount">
                <span>{strings.pos.shiftCountedCash}</span>
                <input
                  id="shift-amount"
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value)}
                  disabled={submitting}
                />
              </label>
            </>
          )}

          {!isOpen && cashMoves.length > 0 ? (
            <div className="shift-cash-moves">
              <div className="kv">
                <span>{strings.pos.cashMovement}</span>
                <b>{formatMoney(cashMovesTotal, currency)}</b>
              </div>
              {cashMoves.map((move) => (
                <div className="kv" key={move.id}>
                  <span>{move.name}</span>
                  <b>{formatMoney(move.amount, currency)}</b>
                </div>
              ))}
            </div>
          ) : null}

          {!isOpen ? (
            <div className="kv total">
              <span>{strings.pos.shiftDifference}</span>
              <b className={difference === 0 ? "ok" : "danger"}>
                {formatMoney(difference, currency)}
              </b>
            </div>
          ) : null}

          {pendingCount > 0 ? (
            <div className="provisional">
              <span>i</span>
              <div>
                <b>{strings.pos.pendingOrders(pendingCount)}</b>
                Sinkronkan order sebelum menutup shift agar tidak ada antrean tertinggal.
              </div>
            </div>
          ) : null}

          {error ? (
            <p className="error-box" role="alert">
              {error.message} <code>{error.code}</code>
            </p>
          ) : null}

          <div className="sc-actions">
            <button type="button" className="link-button" onClick={onClose} disabled={submitting}>
              Batal
            </button>
            <button type="submit" className="checkout" disabled={submitting}>
              {submitting
                ? strings.pos.shiftProcessing
                : isOpen
                  ? strings.pos.shiftOpenAction
                  : strings.pos.shiftCloseAction}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
