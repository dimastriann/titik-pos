import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

import {
  type Currency,
  dailyReport,
  exportDailyReport,
  exportDiagnostics,
  getShiftHistory,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type DataScreenProps = {
  currency: Currency;
};

function formatShiftTime(value: string | null): string {
  if (!value) {
    return "—";
  }
  const parsed = new Date(`${value.replace(" ", "T")}Z`);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(parsed);
}

export function DataScreen({ currency }: DataScreenProps) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const reportQuery = useQuery({
    queryKey: ["dailyReport", date],
    queryFn: () => dailyReport(date),
  });
  const historyQuery = useQuery({
    queryKey: ["shiftHistory"],
    queryFn: () => getShiftHistory(20),
    staleTime: 60_000,
    retry: false,
  });
  const report = reportQuery.data;
  const history = historyQuery.data?.items ?? [];
  const [exportPath, setExportPath] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [diagnosticsPath, setDiagnosticsPath] = useState<string | null>(null);
  const [diagnosticsError, setDiagnosticsError] = useState<string | null>(null);
  const [exportingDiagnostics, setExportingDiagnostics] = useState(false);

  const runExport = async () => {
    setExporting(true);
    setExportPath(null);
    setExportError(null);
    try {
      setExportPath(await exportDailyReport(date));
    } catch (err) {
      setExportError(toApiError(err).message);
    } finally {
      setExporting(false);
    }
  };

  const runDiagnosticsExport = async () => {
    setExportingDiagnostics(true);
    setDiagnosticsPath(null);
    setDiagnosticsError(null);
    try {
      setDiagnosticsPath(await exportDiagnostics());
    } catch (err) {
      setDiagnosticsError(toApiError(err).message);
    } finally {
      setExportingDiagnostics(false);
    }
  };

  return (
    <section className="orders-screen">
      <div className="review-head">
        <div>
          <p className="eyebrow">TitikPOS</p>
          <h1>{strings.pos.dataTitle}</h1>
          <p className="muted">{strings.pos.dataReport}</p>
        </div>
        <div className="data-actions">
          <input
            aria-label={strings.pos.dataDate}
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            disabled={reportQuery.isFetching}
          />
          <button
            type="button"
            className="btn"
            onClick={() => void runExport()}
            disabled={exporting}
          >
            {exporting ? strings.pos.processing : strings.pos.dataExport}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void runDiagnosticsExport()}
            disabled={exportingDiagnostics}
          >
            {exportingDiagnostics ? strings.pos.processing : strings.pos.dataDiagnostics}
          </button>
        </div>
      </div>

      {exportPath ? (
        <p className="banner success" role="status">
          {strings.pos.dataExportDone(exportPath)}
        </p>
      ) : null}

      {exportError ? (
        <p className="error-box" role="alert">
          {exportError}
        </p>
      ) : null}

      {diagnosticsPath ? (
        <p className="banner success" role="status">
          {strings.pos.dataDiagnosticsDone(diagnosticsPath)}
        </p>
      ) : null}

      {diagnosticsError ? (
        <p className="error-box" role="alert">
          {diagnosticsError}
        </p>
      ) : null}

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

      {historyQuery.error ? (
        <p className="error-box" role="alert">
          {toApiError(historyQuery.error).message}
        </p>
      ) : null}

      <article className="card data-card">
        <h2>{strings.pos.dataShiftHistory}</h2>
        {history.length === 0 ? (
          <p className="empty">{strings.pos.dataShiftHistoryEmpty}</p>
        ) : (
          <div className="order-table-wrap">
            <table className="order-table">
              <thead>
                <tr>
                  <th>{strings.pos.dataShiftSession}</th>
                  <th>{strings.pos.dataShiftCashier}</th>
                  <th>{strings.pos.dataShiftPeriod}</th>
                  <th className="right">{strings.pos.shiftOrders}</th>
                  <th className="right">{strings.pos.dataSales}</th>
                  <th className="right">{strings.pos.dataShiftClosing}</th>
                  <th className="right">{strings.pos.dataShiftDifference}</th>
                </tr>
              </thead>
              <tbody>
                {history.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <b>{session.name}</b>
                      <small className="muted"> {session.state}</small>
                    </td>
                    <td>{session.cashier_name}</td>
                    <td>
                      {formatShiftTime(session.start_at)}
                      <br />
                      <small className="muted">{formatShiftTime(session.stop_at)}</small>
                    </td>
                    <td className="right">{session.order_count}</td>
                    <td className="right">{formatMoney(session.sales, currency)}</td>
                    <td className="right">
                      {session.closing_balance == null
                        ? "—"
                        : formatMoney(session.closing_balance, currency)}
                    </td>
                    <td
                      className={`right ${
                        session.closing_difference == null
                          ? ""
                          : session.closing_difference === 0
                            ? "ok"
                            : "danger"
                      }`}
                    >
                      {session.closing_difference == null
                        ? "—"
                        : formatMoney(session.closing_difference, currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </article>
    </section>
  );
}
