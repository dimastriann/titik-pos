import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";

import { type Currency, cashInOut, type ShiftSession } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type CashDialogProps = {
  currency: Currency;
  session: ShiftSession | null;
  onClose: () => void;
  onSuccess: () => void;
};

export function CashDialog({ currency, session, onClose, onSuccess }: CashDialogProps) {
  const factor = 10 ** currency.decimal_places;
  const [movementType, setMovementType] = useState<"in" | "out">("in");
  const [amount, setAmount] = useState("0");
  const [reason, setReason] = useState("");
  const mutation = useMutation({
    mutationFn: () => cashInOut(movementType, Math.round((Number(amount) || 0) * factor), reason),
    onSuccess: () => onSuccess(),
  });
  const error = mutation.error ? toApiError(mutation.error) : null;
  const minorAmount = Math.round((Number(amount) || 0) * factor);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (minorAmount > 0) {
      mutation.mutate();
    }
  };

  return (
    <section className="shift-screen">
      <form className="shift-card" onSubmit={submit}>
        <div className="sc-head">
          <small>{strings.pos.cashMovement}</small>
          <h2>{strings.pos.cashMovement}</h2>
          <p>{session ? session.name : "-"}</p>
        </div>

        <div className="sc-body">
          <div className="language-row">
            <button
              type="button"
              className={`chip ${movementType === "in" ? "active" : ""}`}
              onClick={() => setMovementType("in")}
              disabled={mutation.isPending}
            >
              {strings.pos.cashIn}
            </button>
            <button
              type="button"
              className={`chip ${movementType === "out" ? "active" : ""}`}
              onClick={() => setMovementType("out")}
              disabled={mutation.isPending}
            >
              {strings.pos.cashOut}
            </button>
          </div>

          <label className="input-field" htmlFor="cash-amount">
            <span>{strings.pos.cashAmount}</span>
            <input
              id="cash-amount"
              type="number"
              min="0"
              step="0.01"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              disabled={mutation.isPending}
            />
          </label>
          <p className="muted">{formatMoney(minorAmount, currency)}</p>

          <label className="input-field" htmlFor="cash-reason">
            <span>{strings.pos.cashReason}</span>
            <input
              id="cash-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={strings.pos.cashReasonPlaceholder}
              disabled={mutation.isPending}
            />
          </label>

          {error ? (
            <p className="error-box" role="alert">
              {error.message} <code>{error.code}</code>
            </p>
          ) : null}

          <div className="sc-actions">
            <button
              type="button"
              className="link-button"
              onClick={onClose}
              disabled={mutation.isPending}
            >
              {strings.pos.cancel}
            </button>
            <button
              type="submit"
              className="checkout"
              disabled={mutation.isPending || minorAmount <= 0}
            >
              {mutation.isPending ? strings.pos.shiftProcessing : strings.pos.cashSave}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
