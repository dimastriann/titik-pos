import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { type Currency, dailyReport, openShift } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type PreOrderScreenProps = {
  currency: Currency;
  online: boolean;
  previousClosingBalance: number;
  pendingCount: number;
  reviewCount: number;
  onOpened: () => void;
  onContinueOffline: () => void;
  onOpenReview: () => void;
  onOpenSettings: () => void;
};

export function PreOrderScreen({
  currency,
  online,
  previousClosingBalance,
  pendingCount,
  reviewCount,
  onOpened,
  onContinueOffline,
  onOpenReview,
  onOpenSettings,
}: PreOrderScreenProps) {
  const [amount, setAmount] = useState(
    previousClosingBalance > 0 ? (previousClosingBalance / factor(currency)).toString() : "0",
  );
  const reportQuery = useQuery({
    queryKey: ["preOrderReport"],
    queryFn: () => dailyReport(),
  });
  const openMutation = useMutation({
    mutationFn: () => openShift(Math.round((Number(amount) || 0) * factor(currency))),
    onSuccess: onOpened,
  });

  return (
    <section className="pre-order-screen">
      <article className="card pre-hero">
        <div className="pre-brand">
          <div className="pre-logo">T</div>
          <div>
            <p className="eyebrow">TitikPOS</p>
            <h1>{strings.pos.preTitle}</h1>
            <p className="muted">{strings.pos.preSubtitle}</p>
          </div>
        </div>
        <span className={`status-pill ${online ? "online" : "offline"}`}>
          <i />
          {online ? strings.pos.statusOnline : strings.pos.statusOffline}
        </span>
      </article>

      <div className="order-stats">
        <article className="order-stat">
          <small>{strings.pos.preLastShift}</small>
          <b>{formatMoney(previousClosingBalance, currency)}</b>
          <span>{strings.pos.preSummaryHint}</span>
        </article>
        <article className="order-stat">
          <small>{strings.pos.dataSales}</small>
          <b>{formatMoney(reportQuery.data?.total ?? 0, currency)}</b>
          <span>
            {reportQuery.data?.order_count ?? 0} {strings.pos.dataOrders}
          </span>
        </article>
        <article className="order-stat">
          <small>{strings.pos.ordersPending}</small>
          <b>{pendingCount}</b>
          <span>{strings.pos.pendingOrders(pendingCount)}</span>
        </article>
        <article className="order-stat">
          <small>{strings.pos.ordersReview}</small>
          <b>{reviewCount}</b>
          <span>{strings.pos.reviewTitle}</span>
        </article>
      </div>

      <article className="card pre-actions">
        <label className="input-field">
          <span>{strings.pos.preOpeningCash}</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            disabled={openMutation.isPending}
          />
        </label>

        {openMutation.error ? (
          <p className="error-box" role="alert">
            {toApiError(openMutation.error).message}
          </p>
        ) : null}
        {!online && !openMutation.error ? (
          <p className="banner" role="status">
            {strings.pos.preOpenDisabled}
          </p>
        ) : null}

        <div className="pre-buttons">
          <button
            type="button"
            className="checkout"
            onClick={() => openMutation.mutate()}
            disabled={!online || openMutation.isPending}
          >
            {openMutation.isPending ? strings.pos.processing : strings.pos.preOpenShift}
          </button>
          <button type="button" className="link-button" onClick={onContinueOffline}>
            {strings.pos.preContinueOffline}
          </button>
        </div>
        <p className="muted">{strings.pos.preOfflineHint}</p>

        <div className="pre-links">
          <button type="button" className="link-button" onClick={onOpenReview}>
            {strings.pos.reviewNav}
          </button>
          <button type="button" className="link-button" onClick={onOpenSettings}>
            {strings.pos.settingsNav}
          </button>
        </div>
      </article>
    </section>
  );
}

function factor(currency: Currency): number {
  return 10 ** currency.decimal_places;
}
