# POS Tauri — Planning & System Design

> Planning document for a desktop + mobile POS application based on **Tauri 2** with **Odoo 20 CE** as the backend (*system of record*), **offline-first**, and a migration path to a **Rust + Postgres backend**.
>
> The MVP target is **behavioral parity with the Odoo POS frontend** (themes/UX may be better). The architecture is prepared for **scale-up** (tens–hundreds of thousands of transactions/day) through queues & middleware in later phases.
>
> **Working name:** **TitikPOS** (temporary brand; see [Section 21](#21-branding--rebranding)).

- Status: Draft for review
- Version: 0.2
- Last updated: 2026-12-10

---

## Table of Contents

1. [Background & Goals](#1-background--goals)
2. [Scope](#2-scope)
3. [Decisions & Assumptions](#3-decisions--assumptions)
4. [Personas & Roles](#4-personas--roles)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [Architecture](#6-architecture)
7. [Tech Stack](#7-tech-stack)
8. [Domain Model](#8-domain-model)
9. [Canonical API](#9-canonical-api)
10. [Offline & Sync Design](#10-offline--sync-design)
11. [Odoo 20 Integration](#11-odoo-20-integration)
12. [Security](#12-security)
13. [Repo Structure](#13-repo-structure)
14. [Roadmap by Phase](#14-roadmap-by-phase)
15. [Testing Strategy](#15-testing-strategy)
16. [CI/CD & Deployment](#16-cicd--deployment)
17. [Risks & Mitigations](#17-risks--mitigations)
18. [Open Questions](#18-open-questions)
19. [Glossary](#19-glossary)
20. [Future: Scale-Up Architecture](#20-future-scale-up-architecture-queue--middleware)
21. [Branding & Rebranding](#21-branding--rebranding)
22. [Future: AI Assist](#22-future-ai-assist-useful-use-cases)
23. [Documentation Site & User Guide (Planned)](#23-documentation-site--user-guide-planned)

---

## 1. Background & Goals

Build a modern POS application for desktop and mobile with an offline-first experience, using Tauri 2 (a single Rust + web UI codebase). The initial backend is **Odoo 20 CE** as the *system of record* (master data, transactions, accounting, stock). The long-term plan provides a **Rust + Postgres backend** as an alternative, so the client must use a **canonical API contract** that does not depend on Odoo.

**Goals:**

- Transactions continue to run fully offline (sell, pay, print receipt, open/close shift).
- Idempotent synchronization that tolerates network disruptions.
- One UI for desktop and mobile.
- **Behavioral parity with the Odoo POS frontend** (same flows & core features; improved theme/UX).
- Clean integration with Odoo without exposing ORM/JSON-RPC directly to the client.
- Migration path to a Rust backend without changing the client.
- **Scale-ready**: stateless + idempotent API design, ready to insert queues & middleware for tens–hundreds of thousands of transactions/day.

**MVP non-goals:** multi-tenant SaaS, e-commerce, multi-currency, PPOB.

**Post-MVP:** loyalty program, scale-out queue/middleware, advanced analytics.

---

## 2. Scope

### 2.1 MVP — core feature parity with Odoo POS

- Catalog: product grid, categories/tabs, search, barcode.
- Cart: qty, variants, notes, discounts (line/order), tax (PPN).
- Customer: quick select/create, pricelist.
- Payment: cash, card/EDC, QRIS, split payment.
- Receipts (provisional + legal), reprint.
- Shifts & cash: open/close, cash in/out, reconciliation.
- Refund/return, void (before/after sync).
- Order list & order search.
- Catalog & order synchronization, device pairing, offline indicator.
- Basic RBAC, concise sales reports.

### 2.2 Post-MVP

- **Loyalty program** (points, tiers, redemption, vouchers).
- Gift cards, advanced promo engine.
- Advanced analytics & dashboards.
- **Scale-out**: job queues, middleware/BFF, async ingestion, read replica, partitioning.
- **AI assist** (reporting copilot, anomaly, forecast, smart search, support) — see [Section 22](#22-future-ai-assist-useful-use-cases).

### 2.3 Behavioral parity with the Odoo POS Frontend

Expectation: the application should feel like Odoo POS (flows & interactions), not merely look similar.

| Area | Odoo behavior emulated | Notes |
|---|---|---|
| Layout | Two panels: product grid on the left, order summary on the right | Improved theme/UX |
| Catalog | Category tabs, product cards, price badges | Responsive desktop/mobile |
| Search | Type name/barcode, instant results | HID barcode scanner |
| Numpad | Qty/discount/price numpad | Touch-first |
| Customer | Customer button, select/create, show points (post-MVP) | |
| Payment | Payment screen, methods, split, change | QRIS/EDC |
| Receipt | Preview + print + reprint | ESC/POS |
| Shift | Open/close, cash in/out, cash difference | |
| Access | Manager vs cashier permissions for close shift, refund/void, settings, reports | Server-enforced and UI-gated |
| Offline | Status indicator, sync queue, retry | |
| Shortcut | Desktop keyboard shortcuts | F-keys, search |

**UI mockups:** see [`docs/mockups/index.html`](mockups/index.html) — 19 views (catalog, payment, receipt, order list, close shift, mobile, login/pairing, lock, select member, open shift, sync center, quick actions, customer display, discount input, coupon code, daily report, email receipt, settings, start register). Initial theme: **dark maroon** `#8a2334` (can be changed via `theme-maroon.css`). App brand: **TitikPOS**; merchant/outlet: Kopi Senja.

**Out of MVP scope:**

- Purchasing, manufacturing, payroll, full accounting (handled by Odoo).
- Marketplace integrations.

---

## 3. Decisions & Assumptions

| # | Decision | Reason |
|---|---|---|
| D1 | Client ↔ Odoo via **addon `pos_sync_api`** (canonical REST) | Fast, client-focused, does not expose JSON-RPC |
| D2 | Odoo **v20.0 CE self-hosted** as SoT | Matches the choice; verified in Phase 0 |
| D3 | **1 device = 1 `pos.config` = 1 `pos.session`** | Clean session isolation for offline-first |
| D4 | Numbering: **local provisional + Odoo legal** | Tax-safe; avoid fiscal number gaps |
| D5 | **Full offline-first**: SQLite + outbox + idempotency | POS operational requirement |
| D6 | Tauri 2, single desktop+mobile codebase | Efficiency |
| D7 | All client IDs = **UUID**; server maps them | Prevent Odoo ID spoofing |
| D8 | REST contract `/api/v1` + OpenAPI as source of truth | Ready to insert BFF / Rust backend |
| D9 | **Behavioral parity with Odoo POS** for MVP; improved theme/UX | User expectations & easy migration |
| D10 | **Scale-ready by design**: stateless, idempotent APIs; queue/middleware as future | Ready for tens–hundreds of thousands of transactions/day |
| D11 | Working name **TitikPOS**; technical identifiers kept neutral | Easier rebranding without migration |
| D12 | **AI as an assistive layer** post-MVP; not core and not in the transaction path | Maintain reliability & compliance |

**Assumptions:**

- 1 developer + 1 reviewer.
- Locale `id_ID`, currency IDR (integer minor units).
- PPN (VAT) tax.
- Single-company multi-outlet.
- Self-hosted Odoo via Docker; **Python 3.12+**, **PostgreSQL 17+**.
- Hardware to follow (listed in Open Questions).

---

## 4. Personas & Roles

| Role | Needs |
|---|---|
| Cashier | Fast transactions, offline, receipt printing, open/close shift |
| Supervisor | Void/refund, cash corrections, view reports |
| Admin/Device Manager | Device pairing, manage outlets/`pos.config` |
| Finance (Odoo) | Reconciliation, invoices, e-Faktur |

RBAC in the client (menus) + Odoo (record rules per device).

---

## 5. Non-Functional Requirements

| Category | Target |
|---|---|
| Startup | Desktop < 2s, mobile < 3s |
| UI latency | Add-to-cart < 50ms; transaction commit < 200ms |
| Offline | Unlimited operation (disk-limited); no order may be lost |
| Sync | Push < 5s when online; automatic backoff retry |
| Reliability | Idempotent; append-only audit; local backup |
| Throughput | Design target **100,000+ transactions/day**; burst 10–50 TPS; API p95 < 300ms |
| Scalability | Stateless API, horizontal scale, async ingestion via queue (future) |
| Security | TLS, device-bound token, PIN unlock, RBAC |
| Localization | `id_ID`, IDR, PPN, local receipt format |
| Observability | Structured logs, metrics, error tracking |

---

## 6. Architecture

### 6.1 Component diagram

```
┌──────────────────────── Tauri Client (Desktop / Mobile) ────────────────────────┐
│ React + TS UI  ──invoke──►  Rust core                                           │
│   ├─ TanStack Query (server cache)   ├─ SQLite (mirror + outbox)                │
│   ├─ Zustand (cart/shift/UI)         ├─ Sync engine (pull/push/retry)           │
│   ├─ shadcn/ui + Tailwind            ├─ Hardware (ESC/POS, scanner, drawer)     │
│   └─ i18n id/en, IDR                 └─ Secure storage (device token, PIN)      │
│        │ HTTPS REST (Canonical /api/v1)                                         │
└────────┼────────────────────────────────────────────────────────────────────────┘
         ▼
┌──────────────────────── Odoo 20 (System of Record) ────────────────────────────┐
│ pos_sync_api (custom addon)                                                    │
│   controllers/api.py  ─ auth=Bearer device token                               │
│   services/catalog_service.py (delta write_date)                               │
│   services/order_service.py   (idempotent → sync_from_ui v20)                   │
│   services/session_service.py (open/close pos.session, cash)                   │
│   models: sync_device, sync_inbox, sync_cursor                                 │
│ Odoo ORM/Postgres: product, pricelist, account.tax, res.partner, pos.config,   │
│                    pos.session, pos.order, pos.payment, stock.move, account.move│
└────────────────────────────────────────────────────────────────────────────────┘
```

### 6.2 Deployment

```
[Client Tauri] ──HTTPS──► [nginx/Caddy] ──► [Odoo 20] ──► [PostgreSQL]
                                               └─ addons: pos_sync_api
```

- Odoo + Postgres + reverse proxy via Docker Compose.
- Separate staging & production; daily Postgres backups.
- Client distribution: MSI/NSIS (Windows), DMG (macOS), AppImage (Linux), Play Store/App Store (mobile).

### 6.3 Design principles

- **Contract-first**: canonical OpenAPI; the client knows nothing about Odoo.
- **Client-owned IDs**: UUIDv7; idempotent server.
- **Local-first**: write locally first, sync later.
- **Server authority** for prices/tax/legal numbers.

---

## 7. Tech Stack

### 7.1 Summary

| Layer | Technology | Target version |
|---|---|---|
| Desktop/mobile shell | **Tauri** | 2.x |
| Shell/native language | **Rust** | 1.8x (stable) |
| UI framework | **React** | 19 |
| UI language | **TypeScript** | 5.x |
| UI build tool | **Vite** | 6/7 |
| Server state | **TanStack Query** | 5.x |
| Routing | **TanStack Router** (or React Router) | 1.x / 7.x |
| Local UI state | **Zustand** | 5.x |
| Styling | **Tailwind CSS** | 4.x |
| Components | **shadcn/ui + Radix UI** | latest |
| Forms & validation | **react-hook-form + zod** | latest |
| i18n | **i18next** | latest |
| Local DB | **SQLite** via `tauri-plugin-sql` (sqlx) / `rusqlite` | — |
| Secret storage | **tauri-plugin-stronghold** / OS keyring | — |
| ERP backend | **Odoo Community** | 20.0 |
| Backend language | **Python** | 3.12+ |
| Server DB | **PostgreSQL** | 17+ |
| Cache/queue (future) | **Redis** (cache, queue, rate limit) | 7.x |
| Job queue (future) | Redis Streams / RabbitMQ + worker | — |
| Reverse proxy | **nginx / Caddy** | — |
| Container | **Docker + Compose** | — |

### 7.2 Client (Tauri)

| Component | Choice | Reason | Alternative |
|---|---|---|---|
| Shell | Tauri 2.x | Lightweight, single desktop+mobile codebase, native Rust for hardware | Electron (heavy), Flutter |
| UI | React 19 + TS + Vite | Ecosystem, shadcn, hiring | SolidJS, Svelte |
| Server cache | TanStack Query v5 | Cache/refetch/offline-friendly | SWR |
| Routing | TanStack Router | Type-safe routes | React Router 7 |
| Local state | Zustand | Lightweight for cart/shift | Redux Toolkit |
| Styling | Tailwind v4 + shadcn/ui + Radix | Touch-first, fast | MUI, Chakra |
| Forms | react-hook-form + zod | Validation shared with the domain | Formik |
| i18n | i18next | id/en | — |
| Money | integer minor unit (`i64`) | Avoid float errors | `rust_decimal` (if needed) |
| Time | `time` / `chrono` | — | — |

**Tauri plugins:** `sql`, `store`, `stronghold`, `updater` (desktop), `single-instance`, `log`, `notification`, `barcode-scanner` (mobile), `deep-link`, `biometric` (mobile).

**Hardware (Rust):** `escpos` (printer), `serialport` (scanner/scale/printer serial), `rusb` (USB), `btleplug` (Bluetooth). Mobile EDC via native bridge (Kotlin/Swift).

### 7.3 Client versioning & releases

- The app uses **SemVer** `MAJOR.MINOR.PATCH`; the version appears in `package.json`, `Cargo.toml`, and `tauri.conf.json` and must be identical.
- The client sends the `X-TitikPOS-Version` and `X-Contract-Version` headers; `device_info.app_version` is stored at pairing time.
- The API contract stays at `/api/v1`; additive changes in v1, breaking changes → `/api/v2`.
- Compatibility policy: the client supports N-1 minor API versions; the server may reject clients below the minimum for security/fiscal reasons.
- Health/config may return `min_client_version`, `recommended_client_version`, `latest_client_version`, and `update_url` (future).
- The local SQLite has `schema_version` + migrations; the order payload already carries `schema_version`.
- Release: `vX.Y.Z` tag → GitHub Actions builds Windows/macOS/Linux → draft GitHub Release.
- Tauri auto-update (`updater`) implemented for desktop (Settings → About), with signed updater artifacts + GitHub Release `latest.json`; code signing/notarization remains pending platform certificates.
- Mobile distribution is separate (Play Store/App Store) and is **not yet** part of the current desktop workflow.
- Mobile release prerequisites: configurable API base URL + HTTPS, Keychain/Keystore secure storage, Android/iOS projects + signing, network-security config, and hardware/UX validation.
- Order: **Android first** (AAB → Play internal testing), then iOS (IPA → TestFlight/App Store) because it requires a macOS runner + Apple signing.
- The release tag remains `vX.Y.Z`; the mobile pipeline uses a separate workflow and bumps the Android `versionCode` / iOS `CFBundleVersion`.

### 7.4 Backend Odoo (Project A)

| Component | Choice |
|---|---|
| Platform | Self-hosted Odoo 20.0 CE |
| Language | Python 3.12+ |
| DB | PostgreSQL 17+ |
| API | Custom addon `pos_sync_api`, `@http.route(type='json', auth='none')` + Bearer token |
| ORM | `pos.order`, `pos.session`, `pos.payment`, `product.*`, `account.tax`, `res.partner` |
| Integration | `pos.order.sync_from_ui()` (verified in v20) + canonical payload mapping |
| Async job (future) | OCA `queue_job` / external worker |
| Deploy | Docker Compose + nginx/Caddy |

### 7.5 Backend Rust (Project B — later phase)

| Component | Choice | Alternative |
|---|---|---|
| Web framework | Axum 0.8 | Actix Web |
| Runtime | Tokio | — |
| DB driver | SQLx 0.8 (compile-time checked) | Diesel 2 + `diesel-async` |
| DB | PostgreSQL 17 | — |
| Cache/queue | Redis | — |
| Auth | `jsonwebtoken` + `argon2` | — |
| OpenAPI | `utoipa` + Swagger UI | — |
| Validation | `validator` + serde | — |
| Error | `thiserror` / `anyhow` | — |
| Observability | `tracing` + OpenTelemetry | — |
| Job/queue | Tokio tasks / `apalis` | — |
| Testing | `rstest`, `testcontainers`, `insta` | — |

### 7.6 Tooling & quality

| Area | Tool |
|---|---|
| Package manager | pnpm (workspace) |
| UI lint/format | **Biome** (lint + format) |
| Python lint/format | **Ruff** (check + format) |
| Rust lint/format | `clippy` + `rustfmt` |
| UI unit tests | Vitest + Testing Library |
| E2E desktop | Playwright + `tauri-driver` |
| E2E mobile | Maestro |
| Addon tests | Odoo `--test-tags` |
| Contract test | Schemathesis / Prism (OpenAPI) |
| Load tests | k6 |
| CI/CD | GitHub Actions |

> Biome replaces ESLint+Prettier; Ruff replaces Black/Flake8/isort.

### 7.7 Queues, middleware & scaling (future)

The following components are **not** built in the MVP, but the API contract is prepared so they can be inserted easily without changing the client.

| Component | Choice | Function |
|---|---|---|
| API Gateway / BFF | Rust Axum (or nginx + auth layer) | Auth termination, rate limit, routing, cache |
| Queue | Redis Streams / RabbitMQ / Kafka | Buffer order pushes & async jobs |
| Worker | Rust worker / Odoo `queue_job` | Ingest orders, invoices, e-Faktur, notifications |
| Cache | Redis | Catalog, config, idempotency lookups |
| Rate limit | nginx / Redis token bucket | Burst protection |
| Observability | OpenTelemetry + Prometheus + Grafana | Queue & latency metrics |
| Autoscaling | Container orchestration | Horizontal scaling of APIs & workers |
| AI Service (future) | LLM (cloud/self-host) + `pgvector` + RAG | Reporting copilot, anomaly, forecast, smart search, support |

Principles: **stateless API**, **async write path**, **end-to-end idempotency**, **backpressure** when the queue is full. See [Section 20](#20-future-scale-up-architecture-queue--middleware) for details.

---

## 8. Domain Model

**Core entities:**

`Tenant/Company → Outlet → Register (device/pos.config)`; `User → Role`; `Product/Template → Variant → Barcode`; `Category`; `Pricelist`; `Tax`; `Customer`; `Session/Shift`; `Order → OrderLine → Payment`; `Discount/Promo`; `StockMove`; `Return/Refund`; `CashMovement`; `AuditLog`; `SyncOutbox`.

**Order lifecycle**

```
DRAFT → PENDING_PAYMENT → PAID → (SYNCED)
                         │        └─ REFUND / PARTIAL_REFUND
                         └─ VOID

Client: local_pending → sent → accepted | duplicate
                          └─ retryable(backoff) → sent
                          └─ fatal → needs_review
```

**Money rules:** integer minor units; tax rounding follows Odoo (`tax_calculation_rounding_method`); store both client and server totals, flag discrepancies.

---

## 9. Canonical API

Base: `/api/v1`. Error format:

```json
{ "error": { "code": "SESSION_CLOSED", "message": "...", "details": {} } }
```

Error codes: `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION`, `IDEMPOTENCY_CONFLICT`, `SESSION_CLOSED`, `PRICE_MISMATCH`, `STOCK_BLOCKED`, `RATE_LIMITED`, `SERVER_ERROR`.

### 9.1 Auth & Config

| Method | Path | Body / Query | Response |
|---|---|---|---|
| POST | `/auth/pair` | `{pairing_code, device_info}` | `{device_uuid, device_token}` |
| POST | `/auth/login` | `{username, password_or_pin}` | `{access_token, refresh_token, user, outlet, pos_config_id}` |
| POST | `/auth/refresh` | `{refresh_token}` | `{access_token, refresh_token}` |
| GET | `/config` | — | `{outlet, pos_config, payment_methods, tax_config, currency}` |

### 9.2 Catalog (delta)

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/catalog/products` | `since, limit` | `{items, next_cursor, has_more}` |
| GET | `/catalog/prices` | `since, limit` | same |
| GET | `/catalog/taxes` | `since, limit` | same |
| GET | `/catalog/categories` | `since, limit` | same |
| GET | `/customers` | `q, since, limit` | same |

Cursor = base64 `(write_date, id)`; tombstone = `active=false`.

### 9.3 Transaction sync

| Method | Path | Notes |
|---|---|---|
| POST | `/sync/shifts/open` | `{session_uuid, opening_balance}` |
| POST | `/sync/shifts/close` | `{session_uuid, counted_cash}` |
| POST | `/sync/orders` | batch; `Idempotency-Key` per order |
| POST | `/sync/returns` | refer `original_order_uuid` |
| GET | `/health` | heartbeat |

Example order push:

```json
{
  "orders": [{
    "id": "0192f...uuidv7",
    "session_uuid": "0192f...",
    "outlet_id": 12,
    "cashier_id": 7,
    "customer_id": null,
    "lines": [
      { "product_id": 501, "qty": 2, "unit_price": 1500000, "discount": 0,
        "tax_ids": [3], "note": "" }
    ],
    "totals": { "subtotal": 3000000, "discount": 0, "tax": 330000, "total": 3330000 },
    "payments": [{ "method": "cash", "amount": 3330000, "reference": null }],
    "client_created_at": "2026-11-30T10:00:00Z",
    "device_id": "DEV-01",
    "schema_version": 1
  }]
}
```

Response per order: `accepted {pos_order_id, name, invoice}` / `duplicate` / `rejected {code, message}`.

**Idempotency semantics:** same key + same body → replay the result; same key + different body → `409 IDEMPOTENCY_CONFLICT`.

**Odoo 20:** the addon calls `pos.order.sync_from_ui()`; the order `uuid` becomes the idempotency key (drafts are updated, paid orders are ignored).

---

## 10. Offline & Sync Design

**Principle:** write to SQLite first in a single transaction (order + lines + payments + outbox), print the receipt, then sync.

**Startup cycle**

```
start → load config → open SQLite → check device token
  ├─ online → refresh token → pull catalog delta → ensure/local shift → READY
  └─ offline → validate offline token (TTL + device key) → load cache → READY (offline banner)
```

**Outbox & retry**

```
pending → sending → accepted | duplicate
                 └→ retryable → backoff(1s..5m + jitter) → sending
                 └→ fatal → needs_review
```

**Conflict rules**

- Catalog: server-wins; client soft-deletes via tombstone.
- Orders: append-only (no edits), so there are no edit conflicts.
- Price/tax differences: server recomputes; difference > tolerance → `PRICE_MISMATCH`, use server figures, show a notification.

**Offline auth:** TTL-bound device token + local PIN (hashed) + device key; protect against clock manipulation.

**Backup/recovery:** SQLite WAL + periodic exports; reprint/manual recovery procedure when a device fails.

### 10.1 Client SQLite schema (summary)

```
products, taxes, pricelists, categories, customers (mirror server + updated_at, active)
orders(id uuid, session_uuid, status, totals, server_name, invoice, error)
order_lines, payments
outbox(id, type, payload, status, attempts, next_retry_at)
sync_cursor(entity, cursor)
local_session(uuid, opening_balance, opened_at, closed_at)
receipt_seq(device_code, date, last_seq)
```

---

## 11. Odoo 20 Integration

### 11.1 Odoo 20 verification findings (verified)

1. **`create_from_ui` has been removed.** The order ingestion path is `pos.order.sync_from_ui(orders)`.
2. `sync_from_ui` is idempotent by `uuid`: a draft with the same uuid → update; a paid order → ignored.
3. `_process_order` requires `session_id` (the server `pos.session` ID). If the session is closed → find an open session for the same `pos.config`; if none → error.
4. Open session: `pos.config.open_session_if_not_opened()` / `open_ui()`, then `pos.session.set_opening_control(cashbox_value, notes)`.
5. Close session: `pos.session.close_session_from_ui(payment_method_closing={})`; cash data via `get_closing_control_data()`.
6. Cash in/out: `pos.session.try_cash_in_out(type, amount, reason, partner_id)`.
7. Order payload uses Odoo fields: `uuid`, `session_id`, `lines` (commands + `price_subtotal`/`price_subtotal_incl`), `payment_ids`, `amount_*`, `to_invoice`.
8. The v20 security CSV uses the `ir.access` model + file `security/ir.access.csv` (header `id,name,model_id,group_id/id,operation,domain`); `ir.model.access` is not used.
9. Routes with `auth='none'` have no `env.user`; run `sync_from_ui` with the device user's env (`with_user(device.user_id.id).sudo()`).

Fall back to **Odoo 19 CE** only if truly necessary; for v20 use the methods above.

### 11.2 Concept → model mapping

| POS | Odoo |
|---|---|
| Product/variant | `product.template`, `product.product` |
| Pricelist | `product.pricelist`, `product.pricelist.item` |
| Tax | `account.tax` |
| Customer | `res.partner` |
| Cashier | `hr.employee` / `res.users` |
| Outlet/register | `pos.config` |
| Shift | `pos.session` |
| Order/line | `pos.order`, `pos.order.line` |
| Payment | `pos.payment`, `pos.payment.method` |
| Stock | `stock.move`, `stock.quant` |
| Invoice/journal | `account.move`, `account.journal` |

### 11.3 Sessions (1 device = 1 pos.config)

- Pairing creates/links a unique `pos.config` per device.
- A `pos.config` may have only one active device (`pos.sync.device`).
- `open_shift` updates the device **lease** on `pos.config`; the lease is extended via heartbeat and every authenticated API request.
- While the lease is active, Odoo's `/pos/ui` is blocked for that config (hard guard in `pos.config.open_session_if_not_opened/open_ui`), preventing two clients from using the same session.
- `shifts/close` releases the lease; if the client dies, the lease expires and Odoo POS can be opened again.
- `shifts/open`: if a session is open → use it; else create + open; map `session_uuid → session_id`.
- `shifts/close`: set ending cash → `close_session_from_ui(payment_method_closing)` → return the difference.
- Offline orders carry `session_uuid` (not an Odoo ID); the addon ensures the session exists before ingestion.

### 11.4 Numbering

- Local: `PRV-<outlet>-<device>-<yyyymmdd>-<seq>` (unique sequence per device).
- Server: `pos.order.name` = **Order Ref** `<config> - <seq>`; `pos.order.pos_reference` = **Receipt Number** `YY<device>-<config>-<seq>`; invoice `account.move.name`.
- Store the `client_uuid → (server_name, server_reference)` mapping; reprint a "fiscal copy" after sync when requested.
- e-Faktur: online only, batched after sync.

### 11.5 Tax, stock, refunds

- **Tax:** align configuration (inclusive/exclusive, rounding) with Odoo; server recomputes; store both totals.
- **Stock:** if the POS location blocks negatives, allow negative for the POS location or warn-only during sync.
- **Refund:** negative `pos.order` lines + refund method, reference `original_order_uuid`; cache recent orders on the client.
- **Void:** before sync → delete the local outbox; after sync → call void/refund on the server.

### 11.6 Anti-pattern

- Do not write `pos_order` via raw SQL.
- Do not bypass `pos.session` / cash control.
- Do not expose admin RPC/JSON-RPC to the client.

### 11.7 Addon table schema

```
pos_sync_device : name, pairing_code, token_hash, user_id, pos_config_id, device_uuid, last_seen, active
pos_sync_inbox  : client_uuid(uniq), device_id, request_hash, status, pos_order_id, response_json, create/update
pos_sync_cursor : device_id, entity, last_write_date, last_id
```

---

## 12. Security

- Device pairing: short-lived, single-use code; tokens are hashed on the server.
- Bearer tokens, HTTPS only; rate limiting at the reverse proxy.
- A `res.users` per device + record rule to its `pos.config` (prevent cross-outlet access).
- Local PIN for offline unlock; TTL-bound tokens.
- Append-only audit (`pos_sync_inbox`, optionally `mail.message`).
- Client secrets in `stronghold` / OS keyring; never store the Odoo password.
- Least privilege; server-side input validation (schema + field whitelist).

---

## 13. Repo Structure

```
pos/
  apps/pos-client/
    src/                 # React: auth, catalog, cart, checkout, payment, receipt, shift, sync
    src-tauri/src/       # db/, sync/, hardware/, commands/
  odoo/addons/pos_sync_api/
    controllers/, models/, services/, security/, tests/
  contract/
    openapi.yaml
  docs/
    PLANNING.md
    adr/
    mockups/             # HTML/CSS mockup + PNG render
  package.json (pnpm workspace)
```

If using two separate repos: share `contract/openapi.yaml` + a versioned `api-client` package (npm) / crate (Rust).

---

## 14. Roadmap by Phase

> Person-week estimates, assuming 1 developer. MVP (Phase 0–7) ± 18–24 weeks; post-MVP (Phase 8+) separate.

### Phase 0 — Foundations & Verification (≈1 week)

- [x] T0.1 Scaffold monorepo (`apps/pos-client`, `odoo/addons/pos_sync_api`, `contract/`, `docs/adr/`).
- [x] T0.2 Verify Odoo 20 (`sync_from_ui`, sessions, routes, fields).
- [x] T0.3 Write `openapi.yaml` (auth, config, catalog, sync).
- [x] T0.4 ADRs: contract, idempotency, 1:1 sessions, numbering (see [`docs/adr/`](adr/README.md)).

**Acceptance criteria:** valid OpenAPI; ADRs approved; verification results documented.

### Phase 1 — Vertical Slice Read-Only (≈2 weeks)

- [x] T1.1 Addon: manifest, security, `pos_sync_device`, pairing endpoint.
- [x] T1.2 Bearer auth middleware + record isolation (Odoo 20 `ir.access` domain restrictions for device/config/session/order; pairing audit log).
- [x] T1.3 `/config`.
- [x] T1.4 `/catalog/products` (prices, taxes, categories, and cached 128px images embedded in products; delta + cursor).
- [x] T1.5 Client: Tauri scaffold, SQLite migration, repo layer.
- [x] T1.6 Pairing/login screens.
- [x] T1.7 Pull sync + product list from SQLite + search.

**Acceptance criteria:** pairing → pull → catalog displayed without network; no duplicates or misses.

> Client status: pairing, config cache, SQLite catalog, search, cart qty, local checkout/payment with split payment, outbox, order push, hold/resume of local multi-order drafts, open/close shift UI, order list, order detail, and sync retry are present.
> Order-level discounts and direct hardware printing are not yet done. SQLite backups, restore-on-restart, daily reports, connectivity detection with retry/backoff, and classified sync errors are available. Connectivity detection with retry/backoff and classified sync errors (`PRICE_MISMATCH`, `STOCK_BLOCKED`, rejected) are available. Advanced `needs_review` retry is available as a dedicated review screen. ESC/POS byte-stream generation and local spool files are available. Odoo has a TitikPOS Devices monitor menu (pairing, lease, last seen). Offline read/write uses the config cache + SQLite.

### Phase 2 — Local Transaction Core (≈3–4 weeks)

- [x] T2.1 Catalog & search (barcode/keyword).
- [x] T2.2 Cart, qty, tax, line discounts, percentage/fixed-amount order discounts with manager approval, and Odoo-managed coupons with usage limits and idempotent redemption tracking.
- [x] T2.3 Checkout + single-method payment (cash/card/QRIS; split to follow).
- [x] T2.4 Order/lines/payments tables + outbox (atomic transaction).
- [x] T2.5 Provisional receipt + ESC/POS template (byte stream + local spool; hardware adapter pending).
- [x] T2.6 Open/close shift UI + start-register landing with offline continuation.
- [x] T2.7 Flow parity check vs Odoo POS (payment method/reference passthrough, shortcuts, exact-barcode search, shared qty/discount numpad, category tabs, and cached customer selection/creation).
- [x] T2.8 Role-based access parity (Odoo `point_of_sale.group_pos_manager`; `/config` exposes `permissions`; cashier UI hides close shift/refund/void/settings/reports; Odoo enforces manager-only close shift/refund).
- [x] T2.9 Shift cash in/out (manager/accounting permission, Odoo `try_cash_in_out`).

**Acceptance criteria:** fully offline transactions; receipts print; data consistent after restart; core flows equivalent to Odoo POS.

### Phase 3 — Server Ingestion & Sync (≈3–4 weeks)

- [x] T3.1 `/sync/shifts/open|close` + session service.
- [x] T3.2 Idempotent `/sync/orders` (`sync_from_ui`) + inbox.
- [x] T3.3 Number mapping + fiscal copy reprint (legal mapping shown on order detail; synced orders can print a marked fiscal copy).
- [x] T3.4 Sync status UI (pending/accepted/`needs_review`).
- [x] T3.5 `/sync/returns` (idempotent full and partial-line refunds for synced orders).

**Acceptance criteria:** offline orders synced to Odoo without duplicates; legal numbers mapped; shifts reconciled.

### Phase 4 — Offline Hardening (≈2–3 weeks)

- [x] T4.1 Connectivity detection + backoff + jitter.
- [x] T4.2 Handling `PRICE_MISMATCH`, `STOCK_BLOCKED`, `rejected`.
- [x] T4.3 `needs_review` page + manual retry.
- [x] T4.4 Backup/recovery SQLite; WAL tuning (VACUUM INTO + restore-on-restart).
- [x] T4.5 Concise daily reports + cash reconciliation.

**Acceptance criteria:** poor-network scenarios lose no orders; all rejections are visible and actionable.

### Phase 5 — Desktop Hardware & Packaging (≈2 weeks)

- [ ] T5.1 Printer thermal (USB/serial/network) + cash drawer kick (spool + TCP 9100 network adapter and drawer command implemented; manual hardware test pending; USB/serial pending).
- [ ] T5.2 Barcode scanner (HID/serial) (HID keyboard-wedge scan-to-cart implemented; serial pending; manual test pending).
- [ ] T5.3 Customer display (optional) (second-window customer view with live cart updates and paid/payment summary state implemented; manual monitor test pending).
- [ ] T5.4 Auto-update, code signing, installer MSI/DMG/AppImage (installer/portable workflow + updater plugin/UI + updater-signed artifacts + updater release secret done and verified on v0.1.0; OS code signing/notarization pending platform certificates).

**Acceptance criteria:** receipt printing & drawer kick on real hardware; updater works.

### Phase 6 — Mobile (≈4+ weeks)

- [ ] T6.0 Prerequisites: configurable API base URL + HTTPS (URL settings done; mobile secure storage/network-security config pending), Keychain/Keystore secure storage, network-security config.
- [ ] T6.1 Android/iOS builds (Tauri mobile), responsive layout.
- [ ] T6.2 Bluetooth printer + camera scanner.
- [ ] T6.3 Dynamic QRIS (gateway) + native EDC bridge.
- [ ] T6.4 Mobile release pipeline: Android AAB + Play internal testing; iOS IPA + TestFlight.
- [ ] T6.5 Store listing, review, and staged rollout.

**Acceptance criteria:** transactions + printing on mobile; QRIS succeeds; signing/upload pipeline works; passes store review.

### Phase 7 — Reporting, Audit, e-Faktur, Performance (≈3 weeks)

- [x] T7.1 Sales/shift/audit reports (daily sales/payments/products plus refund/void/review counts, manager-only shift history, and CSV export).
- [ ] T7.2 e-Faktur batch.
- [ ] T7.3 Load test (k6) + catalog/order tuning (health/catalog/order harness; catalog 1 VU p95 ~105 ms, catalog 5 VUs p95 ~1.14 s, order push 1 VU p95 ~320 ms; per-device lease throttling and per-config order serialization added; local disposable Docker multi-config run: 2 configs × 1 VU, 196 orders/20s, 0 failures, p95 ~238 ms; 2 VUs per config remains out-of-model and rejected by Odoo sequence contention; production worker-enabled staging run pending).
- [ ] T7.4 Final hardening + operational documentation (Zensical/GitHub Pages docs live with real app screenshots; Rust core smoke covers pair → open shift → offline checkout → order sync → refund → close shift; WebdriverIO + embedded Tauri WebDriver desktop UI E2E covers the same flow against the real Tauri window and a mock Odoo API; Odoo addon tests run in CI with Postgres + `odoo:20.0`; CI jobs for client, Rust, desktop E2E, contract validation, Odoo lint, Odoo integration, docs; local Windows release dry-run built MSI/NSIS/portable artifacts; Tauri updater plugin/UI + updater-signed v0.1.0 release + `latest.json` verified; optional multi-DB selector uses Odoo `X-Odoo-Database`; automatic backup rotation (daily, pre-restore, pre-update; keeps 7 auto backups) and local diagnostics JSON export. Remaining: OS code signing/notarization (needs platform certificates) and clean-machine install/update E2E).

**Acceptance criteria:** accurate reports; load targets met; complete documentation.

### Phase 8 — Future: Loyalty & Scale (post-MVP)

- [ ] T8.1 Loyalty: points, tiers, redemption, vouchers (client + addon).
- [ ] T8.2 Queue & middleware: Redis/RabbitMQ, async ingestion worker.
- [ ] T8.3 BFF / API gateway (optional) in front of Odoo.
- [ ] T8.4 Read replica, order table partitioning, archives.
- [ ] T8.5 Autoscaling & queue observability (SLOs).

**Acceptance criteria:** loyalty works end-to-end; 100k+ transactions/day load tested; queue loses no jobs.

### Phase 9 — Future: AI Assist (post-MVP)

- [ ] T9.1 Reporting copilot (NL → SQL on read replica, allowlist).
- [ ] T9.2 Anomaly & fraud alerts (discounts/voids/refunds/cash differences).
- [ ] T9.3 Forecast & auto-reorder (PO/transfer suggestions to Odoo).
- [ ] T9.4 Smart product search (synonyms, typos, voice).
- [ ] T9.5 RAG support assistant (cashier/printer/sync SOPs).
- [ ] T9.6 Guardrails: tenant isolation, PII redaction, audit, cost budget.

**Acceptance criteria:** AI features are async & feature-flagged; do not block transactions; no PII leaves without controls; configuration actions still require approval.

---

## 15. Testing Strategy

| Layer | Tool | Focus |
|---|---|---|
| Rust core | `cargo test`, `rstest` | sync engine, DB, hardware (mocked) |
| Odoo addon | `--test-tags`, `testcontainers` | mapping, idempotency, sessions |
| Contract | Schemathesis/Prism (OpenAPI) | request/response validation |
| Frontend | Vitest + Testing Library | components, state |
| E2E desktop | WebdriverIO + embedded Tauri WebDriver | transaction flows |
| E2E mobile | Maestro | mobile flows |
| Load | k6 | catalog delta & order push |
| Chaos | network outage simulation | offline/retry |

---

## 16. CI/CD & Deployment

- **CI:** lint + unit + contract tests per PR; desktop E2E (WebdriverIO + embedded Tauri WebDriver); Odoo integration via Docker (`postgres:17` + `odoo:20.0`).
- **Build:** matrix Tauri (Windows/macOS/Linux/Android/iOS); artifact + updater manifest.
- **Signing:** code signing desktop; provisioning mobile.
- **Deploy Odoo:** Docker Compose (odoo, postgres, nginx), staging→prod, daily backups, monitoring.
- **Observability:** structured logs, Sentry/GlitchTip, metrics.

---

## 17. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Odoo 20 breaking change in POS | High | Phase 0 verification; v19 fallback |
| `pos.order` requires an open session | High | 1 device = 1 pos.config; addon manages sessions |
| Legal numbers while offline | High | Provisional + reprint; avoid fiscal lease |
| Tax rounding differences | Medium | Align configuration; server recompute; flag |
| Negative stock blocked | Medium | Allow negative at POS location / warn |
| Orders lost when a device fails | High | WAL + backup + recovery procedure |
| Slow JSON-RPC/ORM | Medium | Batched REST, field whitelist, cache, `write_date` index |
| Offline token misuse | Medium | TTL + PIN + device key |
| Complex mobile EDC/QRIS | Medium | Separate phase; QRIS gateway first |
| Incorrect multi-outlet record rules | High | Per-device isolation tests |

---

## 18. Open Questions

1. Actual hardware list (printer/scanner/drawer/EDC) & models.
2. Tax scheme: PPN inclusive/exclusive; rates; rounding.
3. Whether v1 requires e-Faktur or non-fiscal receipts first.
4. User/auth source: Odoo users or separate POS users.
5. Initial number of outlets & devices.
6. Offline token TTL & PIN policy.
7. Receipt design (logo, footer, QR).
8. Customer display needed?
9. Transaction distribution per outlet & peak TPS for queue sizing (total target 100k+/day).
10. Loyalty requirements (point/tier rules) for the post-MVP phase.

---

## 19. Glossary

- **SoT** — System of Record.
- **pos.config** — a POS point (register) in Odoo; here 1 per device.
- **pos.session** — a shift opened on a `pos.config`.
- **sync_from_ui** — the Odoo 20 method for ingesting orders from the POS frontend (replacement for `create_from_ui`).
- **Outbox** — local queue of events/orders awaiting delivery.
- **Idempotency key** — a marker so retries do not duplicate.
- **Cursor** — a marker of the last catalog sync position.
- **Provisional receipt** — a local receipt number before the Odoo legal number.
- **Parity** — behavioral/feature equivalence with the Odoo POS frontend.
- **BFF** — *Backend for Frontend*; an adapter layer in front of Odoo.
- **Queue** — a message queue for asynchronous processing.
- **Middleware** — an intermediary layer (auth, rate limit, cache, routing).
- **Backpressure** — a mechanism to hold back load when the queue is full.
- **TPS** — transactions per second.
- **DLQ** — *Dead Letter Queue*; a queue for permanently failed jobs.

---

## 20. Future: Scale-Up Architecture (Queue & Middleware)

> **Future feature.** Not built in the MVP, but the API contract and design are prepared so it can be inserted without changing the client.

### 20.1 Target

- **100,000+ transactions/day**; burst **10–50 TPS**; API p95 < 300ms.
- No lost orders; end-to-end idempotency.

### 20.2 Target diagram

```
Clients (Tauri)
   │ HTTPS
   ▼
[API Gateway / BFF]  ── auth, rate limit, cache
   │ enqueue (async)
   ▼
[Queue: Redis Streams / RabbitMQ / Kafka]
   │
   ▼
[Worker pool] ──► [Odoo ORM / Rust core] ──► [PostgreSQL 17 primary]
                        │                         │
                        └── async jobs (invoice, e-Faktur, notif)
                                                  ▼
                                            [Read replica]
```

### 20.3 Principles

- **Stateless API** → horizontal scale.
- **Async write path**: client push → queue → worker → Odoo; fast response (`202`/`207`).
- **End-to-end idempotency**: `client_uuid` + `Idempotency-Key` + queue deduplication.
- **Backpressure**: full queue → `429/503` + `Retry-After`; client backs off.
- **Cache** the catalog in Redis/BFF; invalidation via `write_date`.
- **Read replica** for reports; primary for writes.
- **Partition** the order table by month/outlet; archive old data.
- **Observability**: queue depth, lag, retry, DLQ.

### 20.4 Migration path

1. **MVP**: client → Odoo addon directly.
2. Insert a **Rust BFF** in front of the addon — contract unchanged.
3. Add a **queue + workers**; the addon becomes a consumer.
4. Switch the worker target to **Rust `pos-core` + Postgres** when ready; the client stays the same.

### 20.5 Initial SLOs

- API availability 99.5%.
- Sync success > 99.9% within 5 minutes.
- DLQ < 0.1%.

### 20.6 Implementation notes

- Odoo processes transactions per order; avoid long locks.
- Use OCA `queue_job` for jobs on the Odoo side.
- Monitor contention on `pos.session` and sequences.
- Batch insert orders/lines; index `(outlet_id, created_at)` and `client_uuid`.

---

## 21. Branding & Rebranding

**Working name:** **TitikPOS** (domains `titikpos.com` / `.id` were unused at initial check). The brand is temporary and can be changed after release, with technical notes below.

### 21.1 Principles

- Separate the **display brand** (name, logo, colors) from **technical identifiers** (bundle ID, package name, schema, API path).
- Keep the brand in a single source: `brand.ts` + CSS variables (`--brand`, `--brand-2`).
- Do not hardcode the brand name in the database, schema, API paths, events, or webhooks.
- **App brand ≠ merchant brand**: "TitikPOS" is the app; "Kopi Senja — Sudirman" is a tenant/outlet (from data).

### 21.2 Safe to change after release

- Display name, logo, colors, copy, website, promotional materials.
- Tauri `productName`, title bar, about page, non-legal receipt text.
- Marketing domain + redirects.

### 21.3 Costly / sensitive

| Item | Why | Recommendation |
|---|---|---|
| Bundle ID / `applicationId` / bundle identifier | Cannot be changed on a published app; changing it = a new app (ratings/reviews/users lost) | Neutral: `id.co.<company>.pos` / `com.<company>.pos` |
| Deep link scheme, OAuth client, push keys, associated domains | Tied to the app & store | Decide now, avoid brand names |
| Database/schema/API path/event/webhook names | Migration & integrations | Neutral: `pos_*`, `/api/v1` |
| Support email, contracts, printed materials | Operational/legal | Prepare aliases & redirects |
| Trademarks (DJKI), domains, social handles | Legal & marketing | Register only if confident they will be used for 1–2 years |

### 21.4 Rebranding checklist

- [ ] Change color tokens & logo (one place).
- [ ] Change `productName`, title bar, about page.
- [ ] Change domain/email + redirects.
- [ ] Update store listing, screenshot, metadata.
- [ ] Update docs & marketing materials.
- [ ] **Do not** change the bundle ID unless willing to release a new app.
- [ ] Check trademarks/domain/social handles for the new name (DJKI, IG, TikTok).

### 21.5 Multi-tenant notes

- Merchant/outlet names always come from tenant data, not hardcoded in the UI.
- Receipts show the merchant brand; the app may subtly display "via TitikPOS".

---

## 22. Future: AI Assist (Useful Use Cases)

> **Post-MVP.** AI serves as an **assistive layer** for managers/support, not the transaction core. It is neither in the checkout path nor in the offline-first path.

### 22.1 Principles

- Async/batch; does not block transactions.
- Read-only for analytics; write actions only via human approval.
- Tenant isolation, PII minimization, audit, and cost budgets.
- Per-tenant feature flags; can be disabled without affecting POS.

### 22.2 Priority use cases

| Priority | Use case | Value | Data source | Output |
|---|---|---|---|---|
| 1 | **Reporting copilot** | Managers ask in natural language and get reports/charts immediately | Read replica + allowlisted views | Summaries & charts |
| 2 | **Anomaly & fraud alerts** | Detect unusual discounts/voids/refunds & cash differences | Transactions, shifts, audit log | Alerts to supervisors |
| 3 | **Forecast & auto-reorder** | Predict demand per SKU/outlet/hour | Sales history + Odoo stock | PO/transfer suggestions |
| 4 | **Smart product search** | Synonyms, typos, and voice input in the catalog | Catalog | More relevant search results |
| 5 | **Support assistant (RAG)** | Answer cashier SOP/troubleshooting questions | Internal documents | Answers + SOP links |

### 22.3 Architecture

```
Manager UI ──► AI Service (async) ──► Read replica / feature store
                    │
                    ├─ LLM / embeddings (cloud or self-hosted)
                    ├─ pgvector (embedding index)
                    ├─ guardrails (PII redaction, allowlist, cost)
                    └─ audit log
POS Core / Odoo (transactions) ──► has no direct dependency on AI
```

Notes: separate AI service, async queue, cache, and rate limiting. Text-to-SQL only to allowlisted views; RAG uses internal documents; local models for sensitive data.

### 22.4 Guardrails

- No AI in the transaction/offline path.
- No autonomous decisions on prices/discounts/voids — approval required.
- Does not generate fiscal numbers or post journal entries.
- PII minimization; redaction before sending to external models.
- Audit + token budgets + fallback when the model fails.

### 22.5 AI roadmap

| Phase | Deliverable | Estimate |
|---|---|---|
| AI-1 | Reporting copilot | 3–4 weeks |
| AI-2 | Anomaly & fraud alerts | 2–3 weeks |
| AI-3 | Forecast & auto-reorder | 3–4 weeks |
| AI-4 | Smart product search | 2 weeks |
| AI-5 | Support assistant (RAG) | 2 weeks |

### 22.6 Metrics

- Time-to-insight for reports.
- Anomaly/fraud detection rate & false positives.
- Forecast accuracy (MAPE).
- Search success rate.
- Reduction in support tickets.

### 22.7 Tech stack (future)

- LLMs: cloud API or self-hosted (vLLM/Ollama) for sensitive data.
- Embedding + `pgvector` (Postgres) / Redis.
- Text-to-SQL with allowlists & query budgets.
- RAG: internal document chunking + reranking.
- Observability: latency, token cost, accuracy, audit.

---

## 23. Documentation Site & User Guide (Implemented — initial version)

> **Status: docs site implemented and deployed.** `mkdocs.yml`, `requirements-docs.txt`, `.github/workflows/docs.yml`, custom maroon/white light-dark theme, and the first public guide set are in place. GitHub Pages is configured with **Source: GitHub Actions**. The build migrated from Material for MkDocs to **Zensical 0.1.6** on 15 Dec 2026 using the Material-compatible `classic` theme variant. Real app screenshots, SQLite database page, and changelog page are now included; ongoing maintenance remains.

### 23.1 Goal

Publish technical documentation and a cashier/admin user guide from this repository using **GitHub Pages**, without running a separate documentation server or buying a domain for the first iteration.

The docs site should cover:

- **User guide:** pairing, open/close shift, selling, qty/discount, customers, payment, hold/resume, refund/void, receipts, reports, troubleshooting.
- **Admin guide:** outlet/device setup, Odoo roles, printer/server settings, backup/restore, upgrades.
- **Technical docs:** architecture, canonical API, Odoo sync, offline/outbox, SQLite schema, security, release, load testing.
- **Reference:** FAQ, keyboard shortcuts, glossary, changelog, known limitations.

### 23.2 Stack

| Area | Choice |
|---|---|
| Generator | **Zensical 0.1.6** (Material-compatible `classic` variant) |
| Config | Existing `mkdocs.yml` (Zensical reads it natively) |
| Hosting | GitHub Pages (project site) |
| Build/deploy | GitHub Actions + `actions/deploy-pages` |
| Search | Zensical/Material-compatible built-in client-side search |
| Versioning | Defer; add versioning later if needed |
| Domain | Use `https://<owner>.github.io/<repo>/` first; custom domain later |

Zensical is the maintained successor from the Material for MkDocs team. It uses the existing project structure and configuration, builds the current theme with the `classic` variant, and avoids the Material EOL on 5 May 2027. The repository keeps `mkdocs.yml` so the site remains portable and can still be built by MkDocs for comparison during transition. Docusaurus remains an option if a React-based docs site or stronger versioning is required later.

### 23.3 Repository layout

```text
mkdocs.yml
requirements-docs.txt
.github/workflows/docs.yml
docs/
  index.md
  assets/logo.png
  stylesheets/extra.css
  user-guide/
    getting-started.md
    shifts.md
    selling.md
    payments.md
    refunds.md
    reports.md
    troubleshooting.md
  admin-guide/
    device-pairing.md
    odoo-configuration.md
    roles.md
    backup-restore.md
    upgrades.md
  technical/
    architecture.md
    api.md
    odoo-sync.md
    offline-sync.md
    security.md
    load-testing.md
    release.md
  reference/
    faq.md
    shortcuts.md
    glossary.md
    known-limitations.md
```

Documented changes from the proposal: customer creation is covered in `selling.md`; receipts under `payments.md`; release notes under `releases/`; actual app screenshots under `assets/screenshots/`; database and changelog pages included. The existing `docs/` directory is the source with `exclude_docs` for internal material.

Existing material such as `docs/PLANNING.md`, `docs/adr/`, `docs/mockups/`, and `docs/odoo/` can remain internal or be selectively published. Use Zensical/MkDocs `exclude_docs` (or maintain a separate docs source directory) so internal planning and operational details are not published accidentally.

### 23.4 GitHub Pages deployment plan

- Source: **GitHub Actions**, not a published branch.
- Trigger: push to `main` for docs-related paths, plus manual dispatch.
- PR validation: `zensical build --strict` and link/nav checks.
- Deploy job permissions: `contents: read`, `pages: write`, `id-token: write`.
- Use `actions/configure-pages`, `actions/upload-pages-artifact`, and `actions/deploy-pages`.
- Set `site_url` to the project-page URL (including the repo path) so search/navigation links work under `/<repo>/`.
- Keep docs builds independent from Odoo/Tauri builds.
- No secrets/PII, customer data, internal URLs, or credentials in examples or screenshots.

#### 23.5 Decisions

Implemented defaults:

- Public GitHub Pages project site from day one; enable **Settings → Pages → Source: GitHub Actions**.
- Docs in **English** initially, matching the repository; Indonesian UI strings remain in the app.
- Single current version; `mike` versioning deferred.
- Existing `docs/` used as source with `exclude_docs`: `PLANNING.md`, `adr/`, `mockups/`, `odoo/`.
- Zensical `classic` theme uses TitikPOS maroon/white tokens for light and dark modes, with the 128px app icon as logo/favicon.
- Build command: `zensical build --strict`; dependency constraint: `zensical>=0.1.6,<0.2`.
- No custom domain yet; `site_url` uses the project-page URL including the repo path.
- Deploy only from `main` (plus manual dispatch); pull requests run `mkdocs build --strict` only.

Still open:

1. Custom domain and branding timeline.
2. Screenshot policy: reuse mockups first, then replace with real app screenshots.
3. Bilingual navigation or English-only long term.
4. Ownership/review workflow for keeping the user guide current after feature changes.
5. Zensical is still 0.x; review its release notes and re-run `zensical build --strict` when upgrading the pinned range.
