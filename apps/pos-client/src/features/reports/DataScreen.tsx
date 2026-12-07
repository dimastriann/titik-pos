import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import { type Currency, dailyReport } from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type DataScreenProps = {
  currency: Currency;
};

export function DataScreen({ currency }: DataScreenProps) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const reportQuery = useQuery({
    queryKey: ["dailyReport", date],
    queryFn: () => dailyReport(date),
  });
  const report = reportQuery.data;

  return (
    <section className="orders-screen">
      <div className="review-head">
        <div>
          <p className="eyebrow">TitikPOS</p>
          <h1>{strings.pos.dataTitle}</h1>
          <p className="muted">{strings.pos.dataReport}</p>
        </div>
        <input
          aria-label={strings.pos.dataDate}
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          disabled={reportQuery.isFetching}
        />
      </div>

      {reportQuery.error ? (
        <p className="error-box" role="alert">
          {toApiError(reportQuery.error).message}
        </p>
      ) : null}

      {report ? (
        <article className="card data-card">
          <div className="order-stats">
            <article className="order-stat">
              <small>{strings.pos.dataOrders}</small>
              <b>{report.order_count}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataSales}</small>
              <b>{formatMoney(report.sales, currency)}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataDiscount}</small>
              <b>{formatMoney(report.discount, currency)}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataTax}</small>
              <b>{formatMoney(report.tax, currency)}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataTotal}</small>
              <b>{formatMoney(report.total, currency)}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataRefunds}</small>
              <b>{report.refund_count}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataVoids}</small>
              <b>{report.void_count}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataNeedsReview}</small>
              <b>{report.needs_review_count}</b>
            </article>
            <article className="order-stat">
              <small>{strings.pos.dataPending}</small>
              <b>{report.pending_count}</b>
            </article>
          </div>

          <h2>{strings.pos.dataPayments}</h2>
          {report.payments.length === 0 ? (
            <p className="empty">{strings.pos.ordersEmpty}</p>
          ) : (
            <div className="order-table-wrap">
              <table className="order-table">
                <thead>
                  <tr>
                    <th>{strings.pos.ordersMethod}</th>
                    <th>{strings.pos.dataQty}</th>
                    <th className="right">{strings.pos.dataTotal}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.payments.map((payment) => (
                    <tr key={payment.method}>
                      <td>{payment.method}</td>
                      <td>{payment.count}</td>
                      <td className="right">{formatMoney(payment.amount, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h2>{strings.pos.dataProducts}</h2>
          {report.products.length === 0 ? (
            <p className="empty">{strings.pos.ordersEmpty}</p>
          ) : (
            <div className="order-table-wrap">
              <table className="order-table">
                <thead>
                  <tr>
                    <th>{strings.pos.ordersItem}</th>
                    <th>{strings.pos.dataQty}</th>
                    <th className="right">{strings.pos.dataTotal}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.products.map((product) => (
                    <tr key={product.name}>
                      <td>{product.name}</td>
                      <td>{product.qty}</td>
                      <td className="right">{formatMoney(product.total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      ) : (
        <p className="empty">{strings.common.loading}</p>
      )}
    </section>
  );
}
