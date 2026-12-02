import { type FormEvent, useState } from "react";

import { type Currency, closeShift, openShift, type ShiftSession } from "../../lib/api";
import { type ApiError, toApiError } from "../../lib/errors";
import { strings } from "../../lib/strings";

type ShiftDialogProps = {
  mode: "open" | "close";
  currency: Currency;
  session: ShiftSession | null;
  onClose: () => void;
  onSuccess: () => void;
};

export function ShiftDialog({ mode, currency, session, onClose, onSuccess }: ShiftDialogProps) {
  const isOpen = mode === "open";
  const [amount, setAmount] = useState(
    isOpen && session ? (session.opening_balance / 10 ** currency.decimal_places).toString() : "0",
  );
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const minor = Math.round((Number(amount) || 0) * 10 ** currency.decimal_places);
      if (isOpen) {
        await openShift(minor, notes || undefined);
      } else {
        await closeShift(minor);
      }
      onSuccess();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="shift-title">
        <div className="modal-head">
          <h2 id="shift-title">
            {isOpen ? strings.pos.shiftOpenTitle : strings.pos.shiftCloseTitle}
          </h2>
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

        <p className="muted">{isOpen ? strings.pos.shiftOpenHint : strings.pos.shiftCloseHint}</p>

        <form className="payment-form" onSubmit={submit}>
          <label htmlFor="shift-amount">
            {isOpen ? strings.pos.shiftOpeningBalance : strings.pos.shiftCountedCash}
          </label>
          <input
            id="shift-amount"
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            disabled={submitting}
          />

          {isOpen ? (
            <>
              <label htmlFor="shift-notes">{strings.pos.shiftNotes}</label>
              <input
                id="shift-notes"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                disabled={submitting}
              />
            </>
          ) : null}

          {error ? (
            <p className="error-box" role="alert">
              {error.message} <code>{error.code}</code>
            </p>
          ) : null}

          <button type="submit" className="checkout" disabled={submitting}>
            {submitting
              ? strings.pos.shiftProcessing
              : isOpen
                ? strings.pos.shiftOpenAction
                : strings.pos.shiftCloseAction}
          </button>
        </form>
      </section>
    </div>
  );
}
