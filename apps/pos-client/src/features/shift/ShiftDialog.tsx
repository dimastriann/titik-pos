import { type FormEvent, useEffect, useState } from "react";

import { type Currency, closeShift, openShift, type ShiftSession } from "../../lib/api";
import { type ApiError, toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type ShiftDialogProps = {
  mode: "open" | "close";
  currency: Currency;
  session: ShiftSession | null;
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
  outletName,
  cashierName,
  deviceName,
  pendingCount = 0,
  onClose,
  onSuccess,
}: ShiftDialogProps) {
  const isOpen = mode === "open";
  const factor = 10 ** currency.decimal_places;
  const suggestedCash = !isOpen ? (session?.suggested_cash ?? null) : null;
  const cashSales = !isOpen ? (session?.cash_sales ?? null) : null;
  const [amount, setAmount] = useState(() => {
    if (isOpen) {
      return session ? (session.opening_balance / factor).toString() : "0";
    }
    return suggestedCash && suggestedCash > 0 ? (suggestedCash / factor).toString() : "0";
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const openingBalance = session?.opening_balance ?? 0;
  const counted = Math.round((Number(amount) || 0) * factor);
  const baseline = !isOpen && suggestedCash != null ? suggestedCash : openingBalance;
  const difference = counted - baseline;

  useEffect(() => {
    if (isOpen || suggestedCash == null) {
      return;
    }
    setAmount((suggestedCash / factor).toString());
  }, [isOpen, suggestedCash, factor]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (isOpen) {
        await openShift(counted);
      } else {
        await closeShift(counted);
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
          {!isOpen && cashSales != null ? (
            <div className="kv">
              <span>{strings.pos.shiftCashSales}</span>
              <b>{formatMoney(cashSales, currency)}</b>
            </div>
          ) : null}
          {!isOpen && suggestedCash != null ? (
            <div className="kv">
              <span>{strings.pos.shiftSuggestedCash}</span>
              <b>{formatMoney(suggestedCash, currency)}</b>
            </div>
          ) : null}

          <label className="input-field" htmlFor="shift-amount">
            <span>{isOpen ? strings.pos.shiftOpeningBalance : strings.pos.shiftCountedCash}</span>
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

          {!isOpen ? (
            <div className="kv total">
              <span>Selisih</span>
              <b className={difference === 0 ? "ok" : "danger"}>
                {formatMoney(difference, currency)}
              </b>
            </div>
          ) : null}

          {pendingCount > 0 ? (
            <div className="provisional">
              <span>⚠️</span>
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
