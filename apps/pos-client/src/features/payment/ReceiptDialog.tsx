import { useState } from "react";

import type { Currency, LocalOrder } from "../../lib/api";
import { formatMoney } from "../../lib/money";
import { strings } from "../../lib/strings";
import { calculateLineTotals } from "../../lib/tax";
import type { CartLine } from "../cart/cart-store";

type SyncState = "pending" | "synced" | "review";

type ReceiptDialogProps = {
  order: LocalOrder;
  currency: Currency;
  methodName: string;
  syncState: SyncState;
  lines: CartLine[];
  serverReference: string | null;
  serverName: string | null;
  outletName: string;
  cashierName: string;
  printNotice: string | null;
  onPrint: () => void;
  onNewSale: () => void;
};

const syncLabel: Record<SyncState, string> = {
  pending: strings.pos.syncPending,
  synced: strings.pos.syncSynced,
  review: strings.pos.syncReview,
};

export function ReceiptDialog({
  order,
  currency,
  methodName,
  syncState,
  lines,
  serverReference,
  serverName,
  outletName,
  cashierName,
  printNotice,
  onPrint,
  onNewSale,
}: ReceiptDialogProps) {
  const [printing, setPrinting] = useState(false);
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
            <span>{serverReference ?? order.provisional_number}</span>
            <span>{order.created_at}</span>
          </div>
          <div className="r-dashed" />

          {lines.map(({ product, qty, discount }) => {
            const total = calculateLineTotals({ product, qty, discount }, currency.decimal_places);
            return (
              <div key={product.id} className="r-line">
                <span className="nm">
                  {product.name}
                  {discount > 0 ? ` (-${discount}%)` : ""}
                </span>
                <span>
                  {qty} × {formatMoney(product.price, currency)}
                </span>
                <span>{formatMoney(total.total, currency)}</span>
              </div>
            );
          })}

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
          <div className="r-line">
            <span className="nm">{methodName}</span>
            <span />
            <span>{formatMoney(order.tendered, currency)}</span>
          </div>
          <div className="r-line">
            <span className="nm">{strings.pos.change}</span>
            <span />
            <span>{formatMoney(order.change, currency)}</span>
          </div>

          <div className="qr" />
          <div className="r-foot">
            Terima kasih telah berkunjung!
            <br />
            Transaksi via TitikPOS.
            <br />
            Struk ini bukan bukti fiskal resmi.
            <br />
            Nomor legal diterbitkan saat sinkronisasi.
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
              <b className={syncState === "synced" ? "ok" : "warn"}>{syncLabel[syncState]}</b>
            </div>
            <div className="kv">
              <span>Pembayaran</span>
              <b>Lunas</b>
            </div>
            {serverReference ? (
              <div className="kv">
                <span>Receipt number</span>
                <b>{serverReference}</b>
              </div>
            ) : null}
            {serverName ? (
              <div className="kv">
                <span>Order ref</span>
                <b>{serverName}</b>
              </div>
            ) : null}
          </div>

          {serverReference ? (
            <div className="provisional">
              <span>✅</span>
              <div>
                <b>Nomor legal Odoo</b>
                Receipt number dan order ref sudah diterima dari Odoo.
              </div>
            </div>
          ) : (
            <div className="provisional">
              <span>ℹ️</span>
              <div>
                <b>Nomor provisional</b>
                Nomor legal (POS/xxxxx) diberikan Odoo setelah order tersinkron. Struk fiskal bisa
                dicetak ulang nanti.
              </div>
            </div>
          )}

          <div className="card receipt-actions">
            <div className="section-title">Aksi</div>
            <button
              type="button"
              className="checkout"
              disabled={printing}
              onClick={() => {
                setPrinting(true);
                try {
                  onPrint();
                } finally {
                  setPrinting(false);
                }
              }}
            >
              {strings.pos.printReceipt}
            </button>
            <button type="button" className="link-button" disabled>
              📧 Kirim ke Email
            </button>
            <button type="button" className="link-button" onClick={onNewSale}>
              {strings.pos.newSale}
            </button>
          </div>

          {printNotice ? (
            <p className="muted center" role="status">
              {printNotice}
            </p>
          ) : (
            <p className="muted center">Printer thermal 80mm ? ESC/POS</p>
          )}
        </aside>
      </div>
    </section>
  );
}
