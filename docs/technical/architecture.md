# Architecture

TitikPOS keeps persistence, sync, money rules, and hardware behind Rust/Tauri commands or the Odoo backend. React renders the UI and keeps presentation state.

## Components

| Layer | Technology | Responsibility |
|---|---|---|
| Client UI | React 19, TypeScript, Zustand, TanStack Query | Product grid, cart, dialogs, reports, customer display |
| Desktop shell | Tauri 2 | Native window, commands, keyring, filesystem, printing |
| Local core | Rust, SQLite | Local mirror, orders, outbox, returns, reports, sync |
| Contract | OpenAPI 3.1 | Canonical `/api/v1` schemas and errors |
| Backend | Odoo 20 addon `pos_sync_api` | Pairing, catalog, sessions, order/return sync, coupons, audit |

## Key rules

- **Canonical API:** the client never talks directly to the Odoo ORM. It calls `/api/v1` through the Rust HTTP layer.
- **One device, one register:** a device is paired to one `pos.config`; orders and shifts resolve through that device.
- **Offline-first transactions:** checkout writes the order, lines, payments, and outbox payload in one SQLite transaction.
- **Idempotent orders:** every order and return has a client UUID; Odoo returns the existing result on repeats.
- **Server is authoritative:** prices, discounts, coupons, session state, and numbering are validated in Odoo.
- **Numbering:** the client shows a local provisional reference until Odoo returns legal order and receipt numbers.
- **Logic placement:** sync, persistence, and money rules stay in Rust or Odoo; React handles rendering and UI state.

## Repository layout

```text
apps/pos-client/        React UI
  src-tauri/            Rust commands, SQLite, sync, ESC/POS
contract/               OpenAPI 3.1 contract
odoo/addons/pos_sync_api/  Odoo 20 addon
docs/                   Public docs + internal planning (excluded from site)
loadtest/               k6 catalog/order scenarios
```

See [Canonical API](api.md), [Odoo Sync](odoo-sync.md), and [Offline & Outbox](offline-sync.md).
