import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import {
  backupDatabase,
  type Currency,
  dailyReport,
  getPrinterProfile,
  listBackups,
  type PrinterProfile,
  restoreBackup,
  setPrinterProfile,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type DataScreenProps = {
  currency: Currency;
};

export function DataScreen({ currency }: DataScreenProps) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notice, setNotice] = useState<string | null>(null);
  const [printer, setPrinter] = useState<PrinterProfile>({
    kind: "spool",
    host: "",
    port: 9100,
    drawer_kick: false,
  });
  const printerQuery = useQuery({
    queryKey: ["printerProfile"],
    queryFn: getPrinterProfile,
  });
  useEffect(() => {
    if (printerQuery.data) {
      setPrinter(printerQuery.data);
    }
  }, [printerQuery.data]);
  const backupsQuery = useQuery({ queryKey: ["backups"], queryFn: listBackups });
  const reportQuery = useQuery({
    queryKey: ["dailyReport", date],
    queryFn: () => dailyReport(date),
  });

  const backupMutation = useMutation({
    mutationFn: backupDatabase,
    onSuccess: async (path) => {
      setNotice(strings.pos.dataBackupDone(path));
      await queryClient.invalidateQueries({ queryKey: ["backups"] });
    },
  });
  const restoreMutation = useMutation({
    mutationFn: restoreBackup,
    onSuccess: () => setNotice(strings.pos.dataRestoreDone),
  });
  const printerMutation = useMutation({
    mutationFn: setPrinterProfile,
    onSuccess: async () => {
      setNotice(strings.pos.printerSaved);
      await queryClient.invalidateQueries({ queryKey: ["printerProfile"] });
    },
  });

  const error =
    backupMutation.error ||
    restoreMutation.error ||
    printerMutation.error ||
    backupsQuery.error ||
    reportQuery.error;
  const report = reportQuery.data;

  return (
    <section className="orders-screen">
      <div className="review-head">
        <div>
          <p className="eyebrow">TitikPOS</p>
          <h1>{strings.pos.dataTitle}</h1>
          <p className="muted">{strings.pos.dataRestoreDone}</p>
        </div>
        <button
          type="button"
          className="checkout"
          onClick={() => backupMutation.mutate()}
          disabled={backupMutation.isPending}
        >
          {backupMutation.isPending ? strings.pos.processing : strings.pos.dataBackup}
        </button>
      </div>

      {error ? (
        <p className="error-box" role="alert">
          {toApiError(error).message}
        </p>
      ) : null}
      {notice ? (
        <p className="banner success" role="status">
          {notice}
        </p>
      ) : null}

      <div className="data-grid">
        <article className="card data-card">
          <div className="section-title">{strings.pos.printerTitle}</div>
          <label className="input-field">
            <span>{strings.pos.printerKind}</span>
            <select
              value={printer.kind}
              onChange={(event) =>
                setPrinter((current) => ({
                  ...current,
                  kind: event.target.value === "network" ? "network" : "spool",
                }))
              }
            >
              <option value="spool">{strings.pos.printerSpool}</option>
              <option value="network">{strings.pos.printerNetwork}</option>
            </select>
          </label>
          {printer.kind === "network" ? (
            <>
              <label className="input-field">
                <span>{strings.pos.printerHost}</span>
                <input
                  value={printer.host}
                  onChange={(event) =>
                    setPrinter((current) => ({ ...current, host: event.target.value }))
                  }
                />
              </label>
              <label className="input-field">
                <span>{strings.pos.printerPort}</span>
                <input
                  type="number"
                  min="1"
                  max="65535"
                  value={printer.port}
                  onChange={(event) =>
                    setPrinter((current) => ({
                      ...current,
                      port: Number(event.target.value),
                    }))
                  }
                />
              </label>
            </>
          ) : null}
          <label className="check-row">
            <input
              type="checkbox"
              checked={printer.drawer_kick}
              onChange={(event) =>
                setPrinter((current) => ({
                  ...current,
                  drawer_kick: event.target.checked,
                }))
              }
            />
            <span>{strings.pos.printerDrawer}</span>
          </label>
          <button
            type="button"
            className="checkout"
            onClick={() => printerMutation.mutate(printer)}
            disabled={printerMutation.isPending}
          >
            {printerMutation.isPending ? strings.pos.processing : strings.pos.printerSave}
          </button>
        </article>

        <article className="card data-card">
          <div className="section-title">{strings.pos.dataBackups}</div>
          {backupsQuery.isLoading ? <p className="empty">{strings.common.loading}</p> : null}
          {backupsQuery.data?.length === 0 ? (
            <p className="empty">{strings.pos.dataEmptyBackups}</p>
          ) : null}
          <div className="backup-list">
            {backupsQuery.data?.map((file) => (
              <div className="backup-row" key={file.name}>
                <div>
                  <strong>{file.name}</strong>
                  <span>{file.created_at}</span>
                </div>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => restoreMutation.mutate(file.name)}
                  disabled={restoreMutation.isPending}
                >
                  {strings.pos.dataRestore}
                </button>
              </div>
            ))}
          </div>
        </article>

        <article className="card data-card">
          <div className="review-head">
            <div className="section-title">{strings.pos.dataReport}</div>
            <input
              aria-label={strings.pos.dataDate}
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              disabled={reportQuery.isFetching}
            />
          </div>
          {report ? (
            <>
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
                  <small>{strings.pos.dataTotal}</small>
                  <b>{formatMoney(report.total, currency)}</b>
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
            </>
          ) : (
            <p className="empty">{strings.common.loading}</p>
          )}
        </article>
      </div>
    </section>
  );
}
