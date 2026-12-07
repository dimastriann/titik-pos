import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import {
  type Currency,
  getOrderDetail,
  type Permissions,
  printFiscalCopy,
  printReceipt,
  requestRefund,
  retryOrder,
  syncPendingOrders,
  syncPendingReturns,
  voidOrder,
} from "../../lib/api";
import { toApiError } from "../../lib/errors";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type OrderDetailScreenProps = {
  orderId: string;
  currency: Currency;
  outletName: string;
  cashierName: string;
  permissions: Permissions;
  onBack: () => void;
};

function paymentLabel(method: string): string {
  if (method === "cash") {
    return "Tunai";
  }
  if (method === "bank") {
    return "Kartu / QRIS";
  }
  return method || "-";
}

function statusLabel(status: string): string {
  if (status === "synced") {
    return strings.pos.ordersSynced;
  }
  if (status === "needs_review") {
    return strings.pos.ordersReview;
  }
  if (status === "held") {
    return strings.pos.ordersHeldStatus;
  }
  if (status === "void") {
    return strings.pos.orderDetailVoided;
  }
  return strings.pos.ordersPendingStatus;
}

export function OrderDetailScreen({
  orderId,
  currency,
  outletName,
  cashierName,
  permissions,
  onBack,
}: OrderDetailScreenProps) {
  const queryClient = useQueryClient();
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState("");
  const [refundLineIds, setRefundLineIds] = useState<number[]>([]);
  const [refundNotice, setRefundNotice] = useState<string | null>(null);
  const detailQuery = useQuery({
    queryKey: ["order", orderId],
    queryFn: () => getOrderDetail(orderId),
    retry: false,
  });
  const retryMutation = useMutation({
    mutationFn: async () => {
      await retryOrder(orderId);
      await syncPendingOrders();
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["order", orderId] });
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      await queryClient.invalidateQueries({ queryKey: ["pendingOrders"] });
    },
  });
  const voidMutation = useMutation({
    mutationFn: () => voidOrder(orderId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["order", orderId] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["pendingOrders"] }),
        queryClient.invalidateQueries({ queryKey: ["heldOrders"] }),
        queryClient.invalidateQueries({ queryKey: ["reviewOrders"] }),
      ]);
    },
  });
  const refundMutation = useMutation({
    mutationFn: async (input: { reason: string; line_ids: number[] }) => {
      await requestRefund(orderId, input.reason, input.line_ids);
      await syncPendingReturns();
    },
    onSuccess: async () => {
      setRefundNotice(strings.pos.refundQueued);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["order", orderId] }),
        queryClient.invalidateQueries({ queryKey: ["orders"] }),
        queryClient.invalidateQueries({ queryKey: ["pendingOrders"] }),
      ]);
    },
  });

  if (detailQuery.isLoading) {
    return (
      <section className="receipt-screen">
        <p className="empty">{strings.common.loading}</p>
      </section>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <section className="receipt-screen">
        <div className="card">
          <p className="error-box" role="alert">
            {detailQuery.error ? toApiError(detailQuery.error).message : strings.common.errorTitle}
          </p>
          <button type="button" className="link-button" onClick={onBack}>
            {strings.pos.orderDetailBack}
          </button>
        </div>
      </section>
    );
  }

  const detail = detailQuery.data;
  const order = detail.order;
  const canRetry = order.status === "pending" || order.status === "needs_review";
  const canVoid = (order.status === "held" || canRetry) && permissions.can_void;
  const canRefund = order.status === "synced" && permissions.can_refund;
  const toggleRefundLine = (lineId: number) => {
    setRefundLineIds((current) =>
      current.includes(lineId) ? current.filter((id) => id !== lineId) : [...current, lineId],
    );
  };

  return (
    <section className="receipt-screen">
      <div className="receipt-wrap">
        <article className="receipt-paper">
          <div className="r-head">
            <div className="r-logo">☕</div>
            <b>{outletName.toUpperCase()}</b>
            <small>
              TitikPOS · Outlet {outletName}
              <br />
              Kasir: {cashierName}
            </small>
          </div>
          <div className="r-meta">
            <span>{order.provisional_number}</span>
            <span>{order.created_at}</span>
          </div>
          <div className="r-dashed" />

          {detail.lines.map((line) => (
            <div key={`${line.product_id}-${line.name}`} className="r-line">
              <span className="nm">
                {line.name}
                {line.discount > 0 ? ` (-${line.discount}%)` : ""}
              </span>
              <span>
                {line.qty} × {formatMoney(line.unit_price, currency)}
              </span>
              <span>{formatMoney(line.total, currency)}</span>
            </div>
          ))}

          <div className="r-dashed" />
          <div className="r-line">
            <span className="nm">{strings.pos.itemSubtotal}</span>
            <span />
            <span>{formatMoney(order.subtotal, currency)}</span>
          </div>
          {order.discount > 0 ? (
            <div className="r-line">
              <span className="nm">{strings.pos.itemDiscount}</span>
              <span />
              <span>-{formatMoney(order.discount, currency)}</span>
            </div>
          ) : null}
          <div className="r-line">
            <span className="nm">{strings.pos.itemTax}</span>
            <span />
            <span>{formatMoney(order.tax, currency)}</span>
          </div>
          {order.note ? (
            <div className="r-line">
              <span className="nm">{strings.pos.orderNote}</span>
              <span />
              <span>{order.note}</span>
            </div>
          ) : null}
          <div className="r-dashed" />
          <div className="r-total">
            <span>{strings.pos.itemTotal.toUpperCase()}</span>
            <span>{formatMoney(order.total, currency)}</span>
          </div>
          {order.status !== "held"
            ? detail.payments.map((payment) => (
                <div key={payment.payment_method_id} className="r-line">
                  <span className="nm">{paymentLabel(payment.method)}</span>
                  <span />
                  <span>{formatMoney(payment.amount, currency)}</span>
                </div>
              ))
            : null}
          {order.status !== "held" ? (
            <div className="r-line">
              <span className="nm">{strings.pos.change}</span>
              <span />
              <span>{formatMoney(order.change, currency)}</span>
            </div>
          ) : null}
          <div className="r-foot">
            {order.status === "held"
              ? "Draft lokal — belum dibayar dan belum dikirim ke Odoo."
              : "Nomor legal diterbitkan setelah order tersinkron ke Odoo."}
          </div>
        </article>

        <aside className="receipt-side">
          <div className="card">
            <div className="section-title">Status</div>
            <div className="kv">
              <span>Penyimpanan</span>
              <b className="ok">Tersimpan lokal</b>
            </div>
            <div className="kv">
              <span>{strings.pos.syncLabel}</span>
              <b
                className={
                  order.status === "synced"
                    ? "ok"
                    : order.status === "needs_review"
                      ? "danger"
                      : order.status === "held"
                        ? "held"
                        : order.status === "void"
                          ? "danger"
                          : "warn"
                }
              >
                {statusLabel(order.status)}
              </b>
            </div>
            {detail.server_reference ? (
              <div className="kv">
                <span>Receipt number</span>
                <b>{detail.server_reference}</b>
              </div>
            ) : null}
            {detail.server_name ? (
              <div className="kv">
                <span>{strings.pos.orderDetailSyncedTo}</span>
                <b>{detail.server_name}</b>
              </div>
            ) : null}
          </div>

          {detail.sync_error ? (
            <div className="provisional">
              <span>⚠️</span>
              <div>
                <b>{strings.pos.orderDetailError}</b>
                {detail.sync_error}
              </div>
            </div>
          ) : null}

          <div className="card receipt-actions">
            <div className="section-title">Aksi</div>
            {retryMutation.error ? (
              <p className="error-box" role="alert">
                {toApiError(retryMutation.error).message}
              </p>
            ) : null}
            {canRetry ? (
              <button
                type="button"
                className="checkout"
                onClick={() => retryMutation.mutate()}
                disabled={retryMutation.isPending}
              >
                {retryMutation.isPending ? strings.pos.processing : strings.pos.orderDetailRetry}
              </button>
            ) : null}
            {voidMutation.error ? (
              <p className="error-box" role="alert">
                {toApiError(voidMutation.error).message}
              </p>
            ) : null}
            {canRefund ? (
              <div className="refund-form">
                <label className="input-field">
                  <span>{strings.pos.refundReason}</span>
                  <input
                    value={refundReason}
                    onChange={(event) => setRefundReason(event.target.value)}
                    disabled={refundMutation.isPending}
                  />
                </label>
                <div className="refund-lines">
                  <span>{strings.pos.refundSelectLines}</span>
                  <small>{strings.pos.refundFullOrder}</small>
                  {detail.lines.map((line, index) => (
                    <label key={line.server_line_id ?? index}>
                      <input
                        type="checkbox"
                        checked={
                          line.server_line_id !== null &&
                          refundLineIds.includes(line.server_line_id)
                        }
                        disabled={refundMutation.isPending || line.server_line_id === null}
                        onChange={() => {
                          if (line.server_line_id !== null) {
                            toggleRefundLine(line.server_line_id);
                          }
                        }}
                      />
                      {line.name} — {formatMoney(line.total, currency)}
                    </label>
                  ))}
                </div>
                {refundMutation.error ? (
                  <p className="error-box" role="alert">
                    {toApiError(refundMutation.error).message}
                  </p>
                ) : null}
                {refundNotice ? (
                  <p className="banner success" role="status">
                    {refundNotice}
                  </p>
                ) : null}
                <button
                  type="button"
                  className="link-button danger"
                  onClick={() =>
                    refundMutation.mutate({
                      reason: refundReason,
                      line_ids: refundLineIds,
                    })
                  }
                  disabled={refundMutation.isPending}
                >
                  {refundMutation.isPending
                    ? strings.pos.processing
                    : strings.pos.orderDetailRefund}
                </button>
              </div>
            ) : null}
            {canVoid ? (
              <button
                type="button"
                className="link-button danger"
                onClick={() => voidMutation.mutate()}
                disabled={voidMutation.isPending}
              >
                {voidMutation.isPending ? strings.pos.processing : strings.pos.orderDetailVoid}
              </button>
            ) : null}
            <button
              type="button"
              className="link-button"
              onClick={() => {
                void printReceipt(orderId)
                  .then((path) => setPrintNotice(strings.pos.printSaved(path)))
                  .catch((err) => setPrintNotice(toApiError(err).message));
              }}
            >
              {strings.pos.printReceipt}
            </button>
            {detail.server_reference ? (
              <button
                type="button"
                className="link-button"
                onClick={() => {
                  void printFiscalCopy(orderId)
                    .then((path) => setPrintNotice(strings.pos.printSaved(path)))
                    .catch((err) => setPrintNotice(toApiError(err).message));
                }}
              >
                {strings.pos.printFiscalCopy}
              </button>
            ) : null}
            <button type="button" className="link-button" onClick={onBack}>
              {strings.pos.orderDetailBack}
            </button>
          </div>
          {printNotice ? (
            <p className="muted center" role="status">
              {printNotice}
            </p>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
