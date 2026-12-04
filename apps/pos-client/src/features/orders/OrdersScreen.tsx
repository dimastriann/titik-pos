import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { type Currency, listOrders, type OrderSummary, syncPendingOrders } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

type DateFilter = "today" | "week" | "all";
type StatusFilter = "all" | OrderSummary["status"];

type OrdersScreenProps = {
  search: string;
  currency: Currency;
  onOpenOrder: (orderId: string) => void;
  onResumeOrder?: (orderId: string) => void;
};

function dateDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString().slice(0, 10);
}

function paymentLabel(method: string): string {
  if (!method) {
    return strings.pos.ordersHeld;
  }
  if (method === "cash") {
    return "Tunai";
  }
  if (method === "bank") {
    return "Kartu / QRIS";
  }
  return method;
}

function statusLabel(status: OrderSummary["status"]): string {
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
    return strings.pos.ordersVoid;
  }
  return strings.pos.ordersPendingStatus;
}

export function OrdersScreen({ search, currency, onOpenOrder, onResumeOrder }: OrdersScreenProps) {
  const queryClient = useQueryClient();
  const [dateFilter, setDateFilter] = useState<DateFilter>("today");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const ordersQuery = useQuery({
    queryKey: ["orders"],
    queryFn: listOrders,
    refetchInterval: 30_000,
  });
  const syncMutation = useMutation({
    mutationFn: syncPendingOrders,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["orders"] });
      await queryClient.invalidateQueries({ queryKey: ["pendingOrders"] });
    },
  });

  const today = dateDaysAgo(0);
  const weekStart = dateDaysAgo(6);
  const orders = ordersQuery.data ?? [];
  const salesOrders = orders.filter((order) => order.status !== "held");
  const todayOrders = salesOrders.filter((order) => order.created_at.slice(0, 10) === today);
  const todayTotal = todayOrders.reduce((sum, order) => sum + order.total, 0);
  const pendingCount = orders.filter((order) => order.status === "pending").length;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return orders.filter((order) => {
      const day = order.created_at.slice(0, 10);
      if (dateFilter === "today" && day !== today) {
        return false;
      }
      if (dateFilter === "week" && day < weekStart) {
        return false;
      }
      if (statusFilter !== "all" && order.status !== statusFilter) {
        return false;
      }
      if (!needle) {
        return true;
      }
      return [
        order.provisional_number,
        order.line_names,
        order.payment_method,
        order.server_name ?? "",
      ].some((value) => value.toLowerCase().includes(needle));
    });
  }, [orders, dateFilter, statusFilter, search, today, weekStart]);

  return (
    <section className="orders-screen">
      <div className="order-stats">
        <article className="order-stat">
          <small>{strings.pos.ordersTodaySales}</small>
          <b>{formatMoney(todayTotal, currency)}</b>
          <span>{todayOrders.length} order</span>
        </article>
        <article className="order-stat">
          <small>{strings.pos.ordersCount}</small>
          <b>{todayOrders.length}</b>
          <span>{strings.pos.ordersToday}</span>
        </article>
        <article className="order-stat">
          <small>{strings.pos.ordersAverage}</small>
          <b>
            {formatMoney(
              todayOrders.length ? Math.round(todayTotal / todayOrders.length) : 0,
              currency,
            )}
          </b>
          <span>&nbsp;</span>
        </article>
        <article className="order-stat">
          <small>{strings.pos.ordersPending}</small>
          <b className={pendingCount ? "warn" : "ok"}>{pendingCount}</b>
          <span>{strings.pos.ordersPendingStatus}</span>
        </article>
      </div>

      <div className="order-filters">
        <button
          type="button"
          className={`chip ${dateFilter === "today" ? "active" : ""}`}
          onClick={() => setDateFilter("today")}
        >
          {strings.pos.ordersToday}
        </button>
        <button
          type="button"
          className={`chip ${dateFilter === "week" ? "active" : ""}`}
          onClick={() => setDateFilter("week")}
        >
          {strings.pos.ordersWeek}
        </button>
        <button
          type="button"
          className={`chip ${dateFilter === "all" ? "active" : ""}`}
          onClick={() => setDateFilter("all")}
        >
          {strings.pos.ordersAll}
        </button>
        <span className="spacer" />
        {(
          [
            ["all", strings.pos.ordersAllStatus],
            ["synced", strings.pos.ordersSynced],
            ["pending", strings.pos.ordersPendingStatus],
            ["needs_review", strings.pos.ordersReview],
            ["held", strings.pos.ordersHeldStatus],
            ["void", strings.pos.ordersVoidStatus],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            className={`chip ${statusFilter === value ? "active" : ""}`}
            onClick={() => setStatusFilter(value)}
          >
            {label}
          </button>
        ))}
        {pendingCount > 0 ? (
          <button
            type="button"
            className="link-button"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
          >
            {syncMutation.isPending ? strings.pos.syncing : strings.pos.syncOrders}
          </button>
        ) : null}
      </div>

      {syncMutation.error ? (
        <p className="error-box" role="alert">
          {strings.pos.syncPending}
        </p>
      ) : null}

      {ordersQuery.isLoading ? <p className="empty">{strings.common.loading}</p> : null}
      {ordersQuery.isError ? (
        <p className="error-box" role="alert">
          {strings.common.errorTitle}
        </p>
      ) : null}
      {!ordersQuery.isLoading && filtered.length === 0 ? (
        <p className="empty">{strings.pos.ordersEmpty}</p>
      ) : null}

      {filtered.length > 0 ? (
        <div className="order-table-wrap">
          <table className="order-table">
            <thead>
              <tr>
                <th>{strings.pos.ordersNumber}</th>
                <th>{strings.pos.ordersTime}</th>
                <th>{strings.pos.ordersItem}</th>
                <th className="right">{strings.pos.ordersTotal}</th>
                <th>{strings.pos.ordersMethod}</th>
                <th>{strings.pos.ordersStatus}</th>
                <th className="right">{strings.pos.ordersView}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((order) => (
                <tr key={order.id}>
                  <td>
                    <span className="order-no">{order.provisional_number}</span>
                    {order.server_name ? (
                      <small className="order-sub">{order.server_name}</small>
                    ) : null}
                    {order.server_reference ? (
                      <small className="order-sub">{order.server_reference}</small>
                    ) : null}
                  </td>
                  <td>{order.created_at}</td>
                  <td>
                    <span className="order-items">
                      {order.line_names || "-"} · {order.item_count} item
                    </span>
                  </td>
                  <td className="right">
                    <b>{formatMoney(order.total, currency)}</b>
                  </td>
                  <td>{paymentLabel(order.payment_method)}</td>
                  <td>
                    <span
                      className={`order-status ${
                        order.status === "synced"
                          ? "ok"
                          : order.status === "needs_review"
                            ? "danger"
                            : order.status === "held"
                              ? "held"
                              : order.status === "void"
                                ? "danger"
                                : "warn"
                      }`}
                    >
                      {statusLabel(order.status)}
                    </span>
                  </td>
                  <td className="right">
                    {order.status === "held" && onResumeOrder ? (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => onResumeOrder(order.id)}
                      >
                        {strings.pos.ordersResume}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => onOpenOrder(order.id)}
                      >
                        {strings.pos.ordersView}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
