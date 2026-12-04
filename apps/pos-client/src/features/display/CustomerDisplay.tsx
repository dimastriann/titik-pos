import { useQuery } from "@tanstack/react-query";
import type { Currency, CustomerDisplayPayload } from "../../lib/api";
import { getCustomerDisplayState } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";

const currency: Currency = {
  id: 1,
  name: "IDR",
  symbol: "Rp",
  decimal_places: 2,
};

const emptyDisplay: CustomerDisplayPayload = {
  lines: [],
  item_count: 0,
  subtotal: 0,
  discount: 0,
  tax: 0,
  total: 0,
  payments: [],
  change: 0,
  state: "draft",
  note: "",
  outlet: "TitikPOS",
  cashier: "-",
};

export function CustomerDisplay() {
  const stateQuery = useQuery({
    queryKey: ["customerDisplayState"],
    queryFn: getCustomerDisplayState,
    refetchInterval: 500,
    staleTime: 0,
  });
  const display = stateQuery.data ?? emptyDisplay;

  return (
    <main className="cd-screen">
      <header className="cd-head">
        <div className="cd-brand">
          <div className="cd-logo">T</div>
          <div>
            <b>TitikPOS</b>
            <small>
              {display.outlet} · {strings.pos.displayConnected}
            </small>
          </div>
        </div>
        <div className="cd-cashier">
          <small>{strings.pos.cashierNav}</small>
          <b>{display.cashier}</b>
        </div>
      </header>

      <section className="cd-body">
        {display.state === "paid" ? (
          <div className="cd-paid">
            <h1>{strings.pos.displayPaid}</h1>
            <div className="cd-paid-amount">{formatMoney(display.total, currency)}</div>
            <div className="cd-totals">
              {display.payments.map((payment, index) => (
                <div key={`${payment.name}-${index}`}>
                  <span>
                    {strings.pos.displayMethod}: {payment.name}
                  </span>
                  <b>{formatMoney(payment.amount, currency)}</b>
                </div>
              ))}
              {display.change > 0 ? (
                <div>
                  <span>{strings.pos.displayChange}</span>
                  <b>{formatMoney(display.change, currency)}</b>
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <h1>
              {display.lines.length === 0 ? strings.pos.displayWelcome : strings.pos.displayTitle}
            </h1>
            <p className="cd-hint">
              {display.item_count} {strings.pos.displayItems} · {strings.pos.displayWaiting}
            </p>

            {display.lines.length === 0 ? (
              <p className="cd-empty">{strings.pos.displayEmpty}</p>
            ) : (
              <div className="cd-items">
                {display.lines.map((line, index) => (
                  <div className="cd-item" key={`${line.name}-${index}`}>
                    <span>{line.name}</span>
                    <b>× {line.qty}</b>
                    <strong>{formatMoney(line.total, currency)}</strong>
                  </div>
                ))}
              </div>
            )}

            <div className="cd-totals">
              <div>
                <span>{strings.pos.itemSubtotal}</span>
                <b>{formatMoney(display.subtotal, currency)}</b>
              </div>
              {display.discount > 0 ? (
                <div>
                  <span>{strings.pos.itemDiscount}</span>
                  <b>-{formatMoney(display.discount, currency)}</b>
                </div>
              ) : null}
              <div>
                <span>{strings.pos.itemTax}</span>
                <b>{formatMoney(display.tax, currency)}</b>
              </div>
              <div className="cd-grand">
                <span>{strings.pos.displayTotal}</span>
                <b>{formatMoney(display.total, currency)}</b>
              </div>
              {display.note ? (
                <div className="cd-note">
                  <span>{strings.pos.orderNote}</span>
                  <b>{display.note}</b>
                </div>
              ) : null}
            </div>
          </>
        )}
      </section>

      <footer className="cd-foot">Terima kasih · Transaksi aman via TitikPOS</footer>
    </main>
  );
}
