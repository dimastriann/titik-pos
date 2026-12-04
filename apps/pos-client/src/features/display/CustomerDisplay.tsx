import { emit, listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";

import type { Currency, CustomerDisplayPayload } from "../../lib/api";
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
  outlet: "TitikPOS",
  cashier: "-",
};

export function CustomerDisplay() {
  const [display, setDisplay] = useState<CustomerDisplayPayload>(emptyDisplay);

  useEffect(() => {
    let active = true;
    void listen<CustomerDisplayPayload>("customer-display:update", (event) => {
      if (active) {
        setDisplay(event.payload);
      }
    }).then(() => {
      void emit("customer-display:ready");
    });
    return () => {
      active = false;
    };
  }, []);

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
        <h1>{strings.pos.displayTitle}</h1>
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
        </div>
      </section>

      <footer className="cd-foot">Terima kasih · Transaksi aman via TitikPOS</footer>
    </main>
  );
}
