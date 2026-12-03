# POS Tauri — Planning & System Design

> Dokumen perencanaan untuk aplikasi POS desktop + mobile berbasis **Tauri 2** dengan **Odoo 20 CE** sebagai backend (*system of record*), **offline-first**, dan jalur migrasi ke **backend Rust + Postgres**.
>
> Target MVP adalah **parity perilaku dengan POS frontend Odoo** (tema/UX boleh lebih baik). Arsitektur disiapkan untuk **scale-up** (puluhan–ratusan ribu transaksi/hari) melalui queue & middleware pada fase lanjutan.
>
> **Nama kerja:** **TitikPOS** (brand sementara; lihat [Section 21](#21-branding--rebranding)).

- Status: Draft untuk review
- Versi: 0.2
- Terakhir diperbarui: 2026-11-30

---

## Daftar Isi

1. [Background & Tujuan](#1-background--tujuan)
2. [Scope](#2-scope)
3. [Keputusan & Asumsi](#3-keputusan--asumsi)
4. [Persona & Peran](#4-persona--peran)
5. [Non-Functional Requirements](#5-non-functional-requirements)
6. [Arsitektur](#6-arsitektur)
7. [Tech Stack](#7-tech-stack)
8. [Domain Model](#8-domain-model)
9. [Canonical API](#9-canonical-api)
10. [Desain Offline & Sinkronisasi](#10-desain-offline--sinkronisasi)
11. [Integrasi Odoo 20](#11-integrasi-odoo-20)
12. [Keamanan](#12-keamanan)
13. [Struktur Repo](#13-struktur-repo)
14. [Roadmap per Phase](#14-roadmap-per-phase)
15. [Strategi Testing](#15-strategi-testing)
16. [CI/CD & Deployment](#16-cicd--deployment)
17. [Risiko & Mitigasi](#17-risiko--mitigasi)
18. [Open Questions](#18-open-questions)
19. [Glossary](#19-glossary)
20. [Future: Scale-Up Architecture](#20-future-scale-up-architecture-queue--middleware)
21. [Branding & Rebranding](#21-branding--rebranding)
22. [Future: AI Assist](#22-future-ai-assist-useful-use-cases)

---

## 1. Background & Tujuan

Membangun aplikasi POS modern untuk desktop dan mobile dengan pengalaman offline-first, menggunakan Tauri 2 (satu codebase Rust + web UI). Backend awal adalah **Odoo 20 CE** sebagai *system of record* (master data, transaksi, akuntansi, stok). Rencana jangka panjang menyediakan **backend Rust + Postgres** sebagai alternatif, sehingga client harus memakai **kontrak API kanonik** yang tidak bergantung pada Odoo.

**Tujuan:**

- Transaksi tetap berjalan penuh saat offline (jual, bayar, cetak struk, buka/tutup shift).
- Sinkronisasi idempoten dan tahan gangguan jaringan.
- Satu UI untuk desktop dan mobile.
- **Parity perilaku dengan POS frontend Odoo** (alur & fitur core sama; tema/UX ditingkatkan).
- Integrasi bersih ke Odoo tanpa mengekspos ORM/JSON-RPC langsung ke client.
- Jalur migrasi ke backend Rust tanpa mengubah client.
- **Siap scale-up**: desain API stateless + idempoten, siap disisipi queue & middleware untuk puluhan–ratusan ribu transaksi/hari.

**Non-tujuan MVP:** multi-tenant SaaS, e-commerce, multi-currency, PPOB.

**Post-MVP:** loyalty program, scale-out queue/middleware, analitik lanjutan.

---

## 2. Scope

### 2.1 MVP — parity fitur core POS Odoo

- Katalog: grid produk, kategori/tab, pencarian, barcode.
- Keranjang: qty, varian, catatan, diskon (line/order), pajak (PPN).
- Customer: pilih/buat cepat, pricelist.
- Pembayaran: tunai, kartu/EDC, QRIS, split payment.
- Struk (provisional + legal), reprint.
- Shift & kas: buka/tutup, cash in/out, rekonsiliasi.
- Refund/retur, void (sebelum/sesudah sync).
- Daftar order & pencarian order.
- Sinkronisasi katalog & order, pairing device, indikator offline.
- RBAC dasar, laporan penjualan ringkas.

### 2.2 Post-MVP

- **Loyalty program** (poin, tier, redemption, voucher).
- Gift card, promo engine lanjutan.
- Analitik lanjutan & dashboard.
- **Scale-out**: queue job, middleware/BFF, async ingestion, read replica, partisi.
- **AI assist** (reporting copilot, anomaly, forecast, smart search, support) — lihat [Section 22](#22-future-ai-assist-useful-use-cases).

### 2.3 Parity perilaku dengan POS Frontend Odoo

Ekspektasi: aplikasi terasa seperti POS Odoo (alur & interaksi), bukan sekadar mirip tampilan.

| Area | Perilaku Odoo yang ditiru | Catatan |
|---|---|---|
| Layout | Dua panel: kiri grid produk, kanan ringkasan order | Tema/UX ditingkatkan |
| Katalog | Tab kategori, kartu produk, badge harga | Responsif desktop/mobile |
| Pencarian | Ketik nama/barcode, hasil instan | Barcode scanner HID |
| Numpad | Numpad qty/diskon/harga | Touch-first |
| Customer | Tombol customer, pilih/buat, tampil poin (post-MVP) | |
| Pembayaran | Layar bayar, metode, split, kembalian | QRIS/EDC |
| Struk | Preview + cetak + reprint | ESC/POS |
| Shift | Buka/tutup, cash in/out, selisih kas | |
| Offline | Indikator status, antrian sync, retry | |
| Shortcut | Keyboard shortcut desktop | F-key, search |

**Mockup UI:** lihat [`docs/mockups/index.html`](mockups/index.html) — 17 view (katalog, pembayaran, struk, daftar order, tutup shift, mobile, login/pairing, lock, pilih member, buka shift, sync center, aksi cepat, customer display, input diskon, kode kupon, laporan harian, kirim struk email). Tema awal: **marun gelap** `#8a2334` (bisa diganti via `theme-maroon.css`). App brand: **TitikPOS**; merchant/outlet: Kopi Senja.

**Out of scope MVP:**

- Purchasing, manufaktur, payroll, akuntansi penuh (ditangani Odoo).
- Integrasi marketplace.

---

## 3. Keputusan & Asumsi

| # | Keputusan | Alasan |
|---|---|---|
| D1 | Client ↔ Odoo lewat **addon `pos_sync_api`** (REST kanonik) | Cepat, fokus client, tidak mengekspos JSON-RPC |
| D2 | Odoo **v20.0 CE self-host** sebagai SoT | Sesuai pilihan; diverifikasi di Phase 0 |
| D3 | **1 device = 1 `pos.config` = 1 `pos.session`** | Isolasi sesi bersih untuk offline-first |
| D4 | Penomoran **provisional lokal + legal Odoo** | Aman pajak; hindari gap nomor fiskal |
| D5 | **Full offline-first**: SQLite + outbox + idempotency | Kebutuhan operasional POS |
| D6 | Tauri 2, satu codebase desktop+mobile | Efisiensi |
| D7 | Semua ID dari client = **UUID**; server memetakan | Mencegah spoofing ID Odoo |
| D8 | Kontrak REST `/api/v1` + OpenAPI sebagai source of truth | Siap disisipi BFF / backend Rust |
| D9 | **Parity perilaku dengan POS Odoo** untuk MVP; tema/UX ditingkatkan | Ekspektasi pengguna & migrasi mudah |
| D10 | **Scale-ready by design**: API stateless, idempoten; queue/middleware sebagai future | Siap puluhan–ratusan ribu transaksi/hari |
| D11 | Nama kerja **TitikPOS**; identifier teknis dibuat netral | Memudahkan rebranding tanpa migrasi |
| D12 | **AI sebagai assistive layer** post-MVP; bukan core & tidak di jalur transaksi | Menjaga reliabilitas & kepatuhan |

**Asumsi:**

- 1 developer + 1 reviewer.
- Bahasa `id_ID`, mata uang IDR (integer minor unit).
- Pajak PPN.
- Single-company multi-outlet.
- Odoo self-host via Docker; **Python 3.12+**, **PostgreSQL 17+**.
- Hardware menyusul (didaftar di Open Questions).

---

## 4. Persona & Peran

| Peran | Kebutuhan |
|---|---|
| Kasir | Transaksi cepat, offline, cetak struk, buka/tutup shift |
| Supervisor | Void/refund, koreksi kas, lihat laporan |
| Admin/Device Manager | Pairing device, kelola outlet/`pos.config` |
| Finance (Odoo) | Rekonsiliasi, invoice, e-Faktur |

RBAC di client (menu) + Odoo (record rules per device).

---

## 5. Non-Functional Requirements

| Kategori | Target |
|---|---|
| Startup | Desktop < 2s, mobile < 3s |
| Latensi UI | Add-to-cart < 50ms; commit transaksi < 200ms |
| Offline | Operasi tanpa batas (dibatasi disk); tidak boleh ada order hilang |
| Sync | Push < 5s saat online; retry backoff otomatis |
| Keandalan | Idempoten; audit append-only; backup lokal |
| Throughput | Target desain **100.000+ transaksi/hari**; burst 10–50 TPS; p95 API < 300ms |
| Skalabilitas | API stateless, horizontal scale, async ingestion via queue (future) |
| Keamanan | TLS, device-bound token, PIN unlock, RBAC |
| Lokalisasi | `id_ID`, IDR, PPN, format struk lokal |
| Observability | Log terstruktur, metrik, error tracking |

---

## 6. Arsitektur

### 6.1 Diagram komponen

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
│   services/session_service.py (open/close pos.session, kas)                    │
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
- Staging & production terpisah; backup harian Postgres.
- Client distribusi: MSI/NSIS (Windows), DMG (macOS), AppImage (Linux), Play Store/App Store (mobile).

### 6.3 Prinsip desain

- **Contract-first**: OpenAPI kanonik; client tidak tahu Odoo.
- **Client-owned IDs**: UUIDv7; server idempoten.
- **Local-first**: tulis lokal dulu, sync kemudian.
- **Server authority** untuk harga/pajak/nomor legal.

---

## 7. Tech Stack

### 7.1 Ringkasan

| Layer | Teknologi | Versi target |
|---|---|---|
| Desktop/mobile shell | **Tauri** | 2.x |
| Bahasa shell/native | **Rust** | 1.8x (stable) |
| UI framework | **React** | 19 |
| Bahasa UI | **TypeScript** | 5.x |
| Build tool UI | **Vite** | 6/7 |
| Server state | **TanStack Query** | 5.x |
| Routing | **TanStack Router** (atau React Router) | 1.x / 7.x |
| Local UI state | **Zustand** | 5.x |
| Styling | **Tailwind CSS** | 4.x |
| Komponen | **shadcn/ui + Radix UI** | latest |
| Form & validasi | **react-hook-form + zod** | latest |
| i18n | **i18next** | latest |
| DB lokal | **SQLite** via `tauri-plugin-sql` (sqlx) / `rusqlite` | — |
| Secret storage | **tauri-plugin-stronghold** / OS keyring | — |
| Backend ERP | **Odoo Community** | 20.0 |
| Bahasa backend | **Python** | 3.12+ |
| DB server | **PostgreSQL** | 17+ |
| Cache/queue (future) | **Redis** (cache, queue, rate limit) | 7.x |
| Job queue (future) | Redis Streams / RabbitMQ + worker | — |
| Reverse proxy | **nginx / Caddy** | — |
| Container | **Docker + Compose** | — |

### 7.2 Client (Tauri)

| Komponen | Pilihan | Alasan | Alternatif |
|---|---|---|---|
| Shell | Tauri 2.x | Ringan, satu codebase desktop+mobile, Rust native untuk hardware | Electron (berat), Flutter |
| UI | React 19 + TS + Vite | Ekosistem, shadcn, hiring | SolidJS, Svelte |
| Server cache | TanStack Query v5 | Cache/refetch/offline-friendly | SWR |
| Routing | TanStack Router | Type-safe routes | React Router 7 |
| State lokal | Zustand | Ringan untuk cart/shift | Redux Toolkit |
| Styling | Tailwind v4 + shadcn/ui + Radix | Touch-first, cepat | MUI, Chakra |
| Form | react-hook-form + zod | Validasi shared dengan domain | Formik |
| i18n | i18next | id/en | — |
| Uang | integer minor unit (`i64`) | Hindari error float | `rust_decimal` (bila perlu) |
| Waktu | `time` / `chrono` | — | — |

**Tauri plugins:** `sql`, `store`, `stronghold`, `updater` (desktop), `single-instance`, `log`, `notification`, `barcode-scanner` (mobile), `deep-link`, `biometric` (mobile).

**Hardware (Rust):** `escpos` (printer), `serialport` (scanner/scale/printer serial), `rusb` (USB), `btleplug` (Bluetooth). Mobile EDC via native bridge (Kotlin/Swift).

### 7.3 Versioning client & release

- App memakai **SemVer** `MAJOR.MINOR.PATCH`; versi ada di `package.json`, `Cargo.toml`, dan `tauri.conf.json` dan harus sama.
- Client mengirim header `X-TitikPOS-Version` dan `X-Contract-Version`; `device_info.app_version` disimpan saat pairing.
- Kontrak API tetap `/api/v1`; perubahan additive di v1, breaking → `/api/v2`.
- Kebijakan kompatibilitas: client mendukung API N-1 minor; server boleh menolak client di bawah minimum untuk alasan keamanan/fiskal.
- Health/config dapat mengembalikan `min_client_version`, `recommended_client_version`, `latest_client_version`, dan `update_url` (future).
- SQLite lokal punya `schema_version` + migration; payload order sudah membawa `schema_version`.
- Release: tag `vX.Y.Z` → GitHub Actions build Windows/macOS/Linux → draft GitHub Release.
- Auto-update Tauri (`updater`) menyusul setelah code signing/notarization siap; manifest updater harus ditandatangani.
- Mobile distribution terpisah (Play Store/App Store) dan **belum** masuk workflow desktop saat ini.
- Prasyarat mobile release: API base URL configurable + HTTPS, secure storage Keychain/Keystore, project Android/iOS + signing, network-security config, dan validasi hardware/UX.
- Urutan: **Android dulu** (AAB → Play internal testing), lalu iOS (IPA → TestFlight/App Store) karena butuh macOS runner + Apple signing.
- Tag rilis tetap `vX.Y.Z`; pipeline mobile memakai workflow terpisah dan menaikkan `versionCode` Android / `CFBundleVersion` iOS.

### 7.4 Backend Odoo (Project A)

| Komponen | Pilihan |
|---|---|
| Platform | Odoo 20.0 CE self-host |
| Bahasa | Python 3.12+ |
| DB | PostgreSQL 17+ |
| API | Custom addon `pos_sync_api`, `@http.route(type='json', auth='none')` + Bearer token |
| ORM | `pos.order`, `pos.session`, `pos.payment`, `product.*`, `account.tax`, `res.partner` |
| Integrasi | `pos.order.sync_from_ui()` (verified di v20) + mapping payload kanonik |
| Async job (future) | OCA `queue_job` / worker eksternal |
| Deploy | Docker Compose + nginx/Caddy |

### 7.5 Backend Rust (Project B — fase lanjutan)

| Komponen | Pilihan | Alternatif |
|---|---|---|
| Web framework | Axum 0.8 | Actix Web |
| Runtime | Tokio | — |
| DB driver | SQLx 0.8 (compile-time checked) | Diesel 2 + `diesel-async` |
| DB | PostgreSQL 17 | — |
| Cache/queue | Redis | — |
| Auth | `jsonwebtoken` + `argon2` | — |
| OpenAPI | `utoipa` + Swagger UI | — |
| Validasi | `validator` + serde | — |
| Error | `thiserror` / `anyhow` | — |
| Observability | `tracing` + OpenTelemetry | — |
| Job/queue | Tokio tasks / `apalis` | — |
| Testing | `rstest`, `testcontainers`, `insta` | — |

### 7.6 Tooling & kualitas

| Area | Alat |
|---|---|
| Package manager | pnpm (workspace) |
| Lint/format UI | **Biome** (lint + format) |
| Lint/format Python | **Ruff** (check + format) |
| Lint/format Rust | `clippy` + `rustfmt` |
| Unit test UI | Vitest + Testing Library |
| E2E desktop | Playwright + `tauri-driver` |
| E2E mobile | Maestro |
| Test addon | Odoo `--test-tags` |
| Contract test | Schemathesis / Prism (OpenAPI) |
| Load test | k6 |
| CI/CD | GitHub Actions |

> Biome menggantikan ESLint+Prettier; Ruff menggantikan Black/Flake8/isort.

### 7.7 Antrian, middleware & scaling (future)

Komponen berikut **tidak** dibangun di MVP, tetapi kontrak API sudah disiapkan agar mudah disisipkan tanpa mengubah client.

| Komponen | Pilihan | Fungsi |
|---|---|---|
| API Gateway / BFF | Rust Axum (atau nginx + auth layer) | Terminasi auth, rate limit, routing, cache |
| Queue | Redis Streams / RabbitMQ / Kafka | Buffer push order & job async |
| Worker | Rust worker / Odoo `queue_job` | Ingest order, invoice, e-Faktur, notifikasi |
| Cache | Redis | Katalog, config, idempotency lookup |
| Rate limit | nginx / Redis token bucket | Proteksi burst |
| Observability | OpenTelemetry + Prometheus + Grafana | Metrik antrian & latensi |
| Autoscaling | Container orchestration | Skala horizontal API & worker |
| AI Service (future) | LLM (cloud/self-host) + `pgvector` + RAG | Reporting copilot, anomaly, forecast, smart search, support |

Prinsip: **API stateless**, **write path async**, **idempoten end-to-end**, **backpressure** saat queue penuh. Detail di [Section 20](#20-future-scale-up-architecture-queue--middleware).

---

## 8. Domain Model

**Entitas inti:**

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

**Aturan uang:** integer minor unit; pembulatan pajak mengikuti Odoo (`tax_calculation_rounding_method`); simpan total client + server, flag bila selisih.

---

## 9. Canonical API

Base: `/api/v1`. Format error:

```json
{ "error": { "code": "SESSION_CLOSED", "message": "...", "details": {} } }
```

Kode error: `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION`, `IDEMPOTENCY_CONFLICT`, `SESSION_CLOSED`, `PRICE_MISMATCH`, `STOCK_BLOCKED`, `RATE_LIMITED`, `SERVER_ERROR`.

### 9.1 Auth & Config

| Method | Path | Body / Query | Response |
|---|---|---|---|
| POST | `/auth/pair` | `{pairing_code, device_info}` | `{device_uuid, device_token}` |
| POST | `/auth/login` | `{username, password_or_pin}` | `{access_token, refresh_token, user, outlet, pos_config_id}` |
| POST | `/auth/refresh` | `{refresh_token}` | `{access_token, refresh_token}` |
| GET | `/config` | — | `{outlet, pos_config, payment_methods, tax_config, currency}` |

### 9.2 Katalog (delta)

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/catalog/products` | `since, limit` | `{items, next_cursor, has_more}` |
| GET | `/catalog/prices` | `since, limit` | sama |
| GET | `/catalog/taxes` | `since, limit` | sama |
| GET | `/catalog/categories` | `since, limit` | sama |
| GET | `/customers` | `q, since, limit` | sama |

Cursor = base64 `(write_date, id)`; tombstone = `active=false`.

### 9.3 Sinkronisasi transaksi

| Method | Path | Catatan |
|---|---|---|
| POST | `/sync/shifts/open` | `{session_uuid, opening_balance}` |
| POST | `/sync/shifts/close` | `{session_uuid, counted_cash}` |
| POST | `/sync/orders` | batch; `Idempotency-Key` per order |
| POST | `/sync/returns` | refer `original_order_uuid` |
| GET | `/health` | heartbeat |

Contoh push order:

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

**Semantik idempotency:** key sama + body sama → replay hasil; key sama + body beda → `409 IDEMPOTENCY_CONFLICT`.

**Odoo 20:** addon memanggil `pos.order.sync_from_ui()`; `uuid` order menjadi idempotency key (draft di-update, paid diabaikan).

---

## 10. Desain Offline & Sinkronisasi

**Prinsip:** tulis SQLite dulu dalam satu transaksi (order + lines + payments + outbox), cetak struk, baru sync.

**Siklus startup**

```
start → load config → buka SQLite → cek device token
  ├─ online → refresh token → pull katalog delta → pastikan/lokal shift → READY
  └─ offline → validasi token offline (TTL + device key) → load cache → READY (banner offline)
```

**Outbox & retry**

```
pending → sending → accepted | duplicate
                 └→ retryable → backoff(1s..5m + jitter) → sending
                 └→ fatal → needs_review
```

**Aturan konflik**

- Katalog: server-wins; client soft-delete via tombstone.
- Order: append-only (tidak ada edit), jadi tidak ada konflik edit.
- Harga/pajak beda: server recompute; selisih > toleransi → `PRICE_MISMATCH`, pakai angka server, tampilkan notifikasi.

**Auth offline:** device token ber-TTL + PIN lokal (hash) + device key; lindungi dari manipulasi jam.

**Backup/recovery:** SQLite WAL + ekspor berkala; prosedur reprint/manual recovery bila device rusak.

### 10.1 Skema SQLite client (ringkas)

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

## 11. Integrasi Odoo 20

### 11.1 Temuan verifikasi Odoo 20 (verified)

1. **`create_from_ui` sudah dihapus.** Jalur ingest order adalah `pos.order.sync_from_ui(orders)`.
2. `sync_from_ui` idempoten berdasarkan `uuid`: draft dengan uuid sama → update; order paid → diabaikan.
3. `_process_order` membutuhkan `session_id` (ID `pos.session` server). Jika sesi closed → cari sesi open untuk `pos.config` yang sama; kalau tidak ada → error.
4. Buka sesi: `pos.config.open_session_if_not_opened()` / `open_ui()`, lalu `pos.session.set_opening_control(cashbox_value, notes)`.
5. Tutup sesi: `pos.session.close_session_from_ui(payment_method_closing={})`; data kas via `get_closing_control_data()`.
6. Kas masuk/keluar: `pos.session.try_cash_in_out(type, amount, reason, partner_id)`.
7. Payload order memakai field Odoo: `uuid`, `session_id`, `lines` (commands + `price_subtotal`/`price_subtotal_incl`), `payment_ids`, `amount_*`, `to_invoice`.
8. Security CSV v20 memakai model `ir.access` + file `security/ir.access.csv` (header `id,name,model_id,group_id/id,operation,domain`); `ir.model.access` tidak dipakai.
9. Route `auth='none'` tidak punya `env.user`; jalankan `sync_from_ui` dengan env user device (`with_user(device.user_id.id).sudo()`).

Fallback ke **Odoo 19 CE** hanya jika benar-benar diperlukan; untuk v20 gunakan method di atas.

### 11.2 Mapping konsep → model

| POS | Odoo |
|---|---|
| Produk/varian | `product.template`, `product.product` |
| Pricelist | `product.pricelist`, `product.pricelist.item` |
| Pajak | `account.tax` |
| Customer | `res.partner` |
| Kasir | `hr.employee` / `res.users` |
| Outlet/register | `pos.config` |
| Shift | `pos.session` |
| Order/line | `pos.order`, `pos.order.line` |
| Pembayaran | `pos.payment`, `pos.payment.method` |
| Stok | `stock.move`, `stock.quant` |
| Invoice/jurnal | `account.move`, `account.journal` |

### 11.3 Sesi (1 device = 1 pos.config)

- Pairing membuat/menautkan `pos.config` unik per device.
- Satu `pos.config` hanya boleh punya satu device aktif (`pos.sync.device`).
- `open_shift` memperbarui **lease** perangkat pada `pos.config`; lease diperpanjang lewat heartbeat dan setiap request API terautentikasi.
- Selama lease aktif, `/pos/ui` Odoo diblokir untuk config tersebut (hard guard di `pos.config.open_session_if_not_opened/open_ui`), mencegah dua client memakai session yang sama.
- `shifts/close` melepas lease; jika client mati, lease kedaluwarsa dan Odoo POS bisa dibuka kembali.
- `shifts/open`: jika sesi open → pakai; else create + open; map `session_uuid → session_id`.
- `shifts/close`: set kas akhir → `close_session_from_ui(payment_method_closing)` → kembalikan selisih.
- Order offline membawa `session_uuid` (bukan ID Odoo); addon memastikan sesi ada sebelum ingest.

### 11.4 Penomoran

- Lokal: `PRV-<outlet>-<device>-<yyyymmdd>-<seq>` (sequence unik per device).
- Server: `pos.order.name` = **Order Ref** `<config> - <seq>`; `pos.order.pos_reference` = **Receipt Number** `YY<device>-<config>-<seq>`; invoice `account.move.name`.
- Simpan mapping `client_uuid → (server_name, server_reference)`; reprint "fiscal copy" setelah sync bila diminta.
- e-Faktur: hanya online, batch setelah sync.

### 11.5 Pajak, stok, refund

- **Pajak:** samakan konfigurasi (inklusif/eksklusif, rounding) dengan Odoo; server recompute; simpan dua total.
- **Stok:** jika lokasi POS blokir negatif, izinkan negatif untuk lokasi POS atau warn-only saat sync.
- **Refund:** `pos.order` line negatif + metode refund, refer `original_order_uuid`; cache order terakhir di client.
- **Void:** sebelum sync → hapus outbox lokal; sesudah sync → panggil void/refund di server.

### 11.6 Anti-pattern

- Jangan tulis `pos_order` via SQL langsung.
- Jangan bypass `pos.session` / cash control.
- Jangan ekspos admin RPC/JSON-RPC ke client.

### 11.7 Skema tabel addon

```
pos_sync_device : name, pairing_code, token_hash, user_id, pos_config_id, device_uuid, last_seen, active
pos_sync_inbox  : client_uuid(uniq), device_id, request_hash, status, pos_order_id, response_json, create/update
pos_sync_cursor : device_id, entity, last_write_date, last_id
```

---

## 12. Keamanan

- Device pairing: kode berumur pendek, sekali pakai; token di-hash di server.
- Bearer token, HTTPS only; rate-limit di reverse proxy.
- `res.users` per device + record rule ke `pos.config`-nya (cegah lintas-outlet).
- PIN lokal untuk unlock offline; token ber-TTL.
- Audit append-only (`pos_sync_inbox`, opsional `mail.message`).
- Secret client di `stronghold` / OS keyring; tidak pernah simpan password Odoo.
- Prinsip least privilege; validasi input server-side (schema + whitelist field).

---

## 13. Struktur Repo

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

Jika ingin dua repo terpisah: bagikan `contract/openapi.yaml` + paket `api-client` (npm) / crate (Rust) ber-versi.

---

## 14. Roadmap per Phase

> Estimasi person-week, asumsi 1 developer. MVP (Phase 0–7) ± 18–24 minggu; post-MVP (Phase 8+) terpisah.

### Phase 0 — Fondasi & Verifikasi (≈1 minggu)

- [x] T0.1 Scaffold monorepo (`apps/pos-client`, `odoo/addons/pos_sync_api`, `contract/`, `docs/adr/`).
- [x] T0.2 Verifikasi Odoo 20 (`sync_from_ui`, session, route, field).
- [x] T0.3 Tulis `openapi.yaml` (auth, config, catalog, sync).
- [ ] T0.4 ADR: kontrak, idempotency, sesi 1:1, penomoran.

**Acceptance criteria:** openapi valid; ADR disetujui; hasil verifikasi terdokumentasi.

### Phase 1 — Vertical Slice Read-Only (≈2 minggu)

- [x] T1.1 Addon: manifest, security, `pos_sync_device`, pairing endpoint.
- [ ] T1.2 Bearer auth middleware + record rules.
- [x] T1.3 `/config`.
- [x] T1.4 `/catalog/products` (harga, pajak, kategori embedded di produk; delta + cursor).
- [x] T1.5 Client: Tauri scaffold, SQLite migration, repo layer.
- [x] T1.6 Layar pairing/login.
- [x] T1.7 Sync pull + daftar produk dari SQLite + pencarian.

**Acceptance criteria:** pairing → pull → katalog tampil tanpa jaringan; tidak ada duplikat/terlewat.

> Status client: pairing, cache config, katalog SQLite, pencarian, keranjang qty, checkout/payment lokal dengan split payment, outbox, push order, hold/resume draft lokal multi-order, UI shift buka/tutup, daftar order, detail order, dan retry sinkronisasi sudah ada.
> Diskon, retry UI `needs_review` tingkat lanjut, cetak ESC/POS, dan antrean shift offline belum. Odoo punya menu monitor TitikPOS Devices (pairing, lease, last seen). Offline read/write memakai config cache + SQLite.

### Phase 2 — Transaction Core Lokal (≈3–4 minggu)

- [x] T2.1 Katalog & pencarian (barcode/keyword).
- [x] T2.2 Keranjang, qty, pajak (diskon menyusul).
- [x] T2.3 Checkout + pembayaran single method (tunai/kartu/QRIS; split menyusul).
- [x] T2.4 Tabel order/lines/payments + outbox (transaksi atomik).
- [ ] T2.5 Struk provisional + template ESC/POS.
- [x] T2.6 Shift buka/tutup UI (online; antrean offline menyusul).
- [ ] T2.7 Parity check alur vs POS Odoo (layout 2 panel, numpad, alur bayar, customer).

**Acceptance criteria:** transaksi penuh offline; struk tercetak; data konsisten setelah restart; alur inti setara POS Odoo.

### Phase 3 — Server Ingestion & Sync (≈3–4 minggu)

- [ ] T3.1 `/sync/shifts/open|close` + session service.
- [ ] T3.2 `/sync/orders` idempoten (`sync_from_ui`) + inbox.
- [ ] T3.3 Mapping nomor + reprint fiscal copy.
- [ ] T3.4 UI status sync (pending/accepted/needs_review).
- [ ] T3.5 `/sync/returns`.

**Acceptance criteria:** order offline tersinkron ke Odoo tanpa duplikat; nomor legal terpetakan; shift rekonsiliasi.

### Phase 4 — Offline Hardening (≈2–3 minggu)

- [ ] T4.1 Deteksi konektivitas + backoff + jitter.
- [ ] T4.2 Penanganan `PRICE_MISMATCH`, `STOCK_BLOCKED`, `rejected`.
- [ ] T4.3 Halaman needs_review + retry manual.
- [ ] T4.4 Backup/recovery SQLite; WAL tuning.
- [ ] T4.5 Laporan ringkas harian + rekonsiliasi kas.

**Acceptance criteria:** skenario jaringan buruk tidak kehilangan order; semua penolakan terlihat & bisa ditindak.

### Phase 5 — Desktop Hardware & Packaging (≈2 minggu)

- [ ] T5.1 Printer thermal (USB/serial/network) + cash drawer kick.
- [ ] T5.2 Barcode scanner (HID/serial).
- [ ] T5.3 Customer display (opsional).
- [ ] T5.4 Auto-update, code signing, installer MSI/DMG/AppImage.

**Acceptance criteria:** cetak struk & buka drawer di hardware nyata; updater berfungsi.

### Phase 6 — Mobile (≈4+ minggu)

- [ ] T6.0 Prasyarat: API base URL configurable + HTTPS, secure storage Keychain/Keystore, network-security config.
- [ ] T6.1 Build Android/iOS (Tauri mobile), layout responsif.
- [ ] T6.2 Printer Bluetooth + kamera scanner.
- [ ] T6.3 QRIS dinamis (gateway) + bridge EDC native.
- [ ] T6.4 Pipeline release mobile: Android AAB + Play internal testing; iOS IPA + TestFlight.
- [ ] T6.5 Store listing, review, dan staged rollout.

**Acceptance criteria:** transaksi + cetak di mobile; QRIS sukses; pipeline signing/upload berjalan; lolos review store.

### Phase 7 — Reporting, Audit, e-Faktur, Performance (≈3 minggu)

- [ ] T7.1 Laporan penjualan/shift/audit.
- [ ] T7.2 e-Faktur batch.
- [ ] T7.3 Load test (k6) + tuning katalog/order.
- [ ] T7.4 Hardening akhir + dokumentasi operasional.

**Acceptance criteria:** laporan akurat; load target terpenuhi; dokumentasi lengkap.

### Phase 8 — Future: Loyalty & Scale (post-MVP)

- [ ] T8.1 Loyalty: poin, tier, redemption, voucher (client + addon).
- [ ] T8.2 Queue & middleware: Redis/RabbitMQ, worker async ingestion.
- [ ] T8.3 BFF / API gateway (opsional) di depan Odoo.
- [ ] T8.4 Read replica, partisi tabel order, arsip.
- [ ] T8.5 Autoscaling & observability antrian (SLO).

**Acceptance criteria:** loyalty berjalan end-to-end; beban 100k+ transaksi/hari teruji; queue tidak kehilangan job.

### Phase 9 — Future: AI Assist (post-MVP)

- [ ] T9.1 Reporting copilot (NL → SQL ke read replica, allowlist).
- [ ] T9.2 Anomaly & fraud alerts (diskon/void/refund/selisih kas).
- [ ] T9.3 Forecast & auto-reorder (saran PO/transfer ke Odoo).
- [ ] T9.4 Smart product search (sinonim, typo, voice).
- [ ] T9.5 Support assistant RAG (SOP kasir/printer/sinkronisasi).
- [ ] T9.6 Guardrails: tenant isolation, PII redaction, audit, cost budget.

**Acceptance criteria:** fitur AI async & feature-flagged; tidak memblokir transaksi; tidak ada PII keluar tanpa kontrol; aksi konfigurasi tetap butuh approval.

---

## 15. Strategi Testing

| Layer | Alat | Fokus |
|---|---|---|
| Rust core | `cargo test`, `rstest` | sync engine, DB, hardware (mock) |
| Odoo addon | `--test-tags`, `testcontainers` | mapping, idempotency, sesi |
| Kontrak | Schemathesis/Prism (OpenAPI) | validasi request/response |
| Frontend | Vitest + Testing Library | komponen, state |
| E2E desktop | Playwright + `tauri-driver` | alur transaksi |
| E2E mobile | Maestro | alur mobile |
| Load | k6 | katalog delta & push order |
| Chaos | simulasi putus jaringan | offline/retry |

---

## 16. CI/CD & Deployment

- **CI:** lint + unit + contract test per PR; integrasi Odoo via Docker.
- **Build:** matrix Tauri (Windows/macOS/Linux/Android/iOS); artifact + updater manifest.
- **Signing:** code signing desktop; provisioning mobile.
- **Deploy Odoo:** Docker Compose (odoo, postgres, nginx), staging→prod, backup harian, monitoring.
- **Observability:** log terstruktur, Sentry/GlitchTip, metrik.

---

## 17. Risiko & Mitigasi

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Odoo 20 breaking change pada POS | Tinggi | Verifikasi Phase 0; fallback v19 |
| `pos.order` butuh sesi open | Tinggi | 1 device = 1 pos.config; addon kelola sesi |
| Nomor legal saat offline | Tinggi | Provisional + reprint; hindari lease fiskal |
| Beda pembulatan pajak | Sedang | Samakan konfigurasi; recompute server; flag |
| Stok negatif diblok | Sedang | Allow negative lokasi POS / warn |
| Order hilang saat device rusak | Tinggi | WAL + backup + prosedur recovery |
| JSON-RPC/ORM lambat | Sedang | REST batch, whitelist field, cache, index `write_date` |
| Token offline disalahgunakan | Sedang | TTL + PIN + device key |
| Mobile EDC/QRIS kompleks | Sedang | Fase terpisah; gateway QRIS dulu |
| Multi-outlet record rule salah | Tinggi | Test isolasi per device |

---

## 18. Open Questions

1. Daftar hardware riil (printer/scanner/drawer/EDC) & model.
2. Skema pajak: PPN inklusif/eksklusif; tarif; pembulatan.
3. Apakah v1 wajib e-Faktur atau struk non-fiskal dulu.
4. Sumber user/auth: user Odoo atau user POS terpisah.
5. Jumlah outlet & device awal.
6. TTL token offline & kebijakan PIN.
7. Desain struk (logo, footer, QR).
8. Perlu customer display?
9. Distribusi transaksi per outlet & peak TPS untuk sizing queue (target total 100k+/hari).
10. Kebutuhan loyalty (aturan poin/tier) untuk fase post-MVP.

---

## 19. Glossary

- **SoT** — System of Record.
- **pos.config** — titik POS (register) di Odoo; di sini 1 per device.
- **pos.session** — shift yang dibuka pada `pos.config`.
- **sync_from_ui** — method Odoo 20 untuk ingest order dari frontend POS (pengganti `create_from_ui`).
- **Outbox** — antrian lokal event/order yang menunggu dikirim.
- **Idempotency key** — penanda agar pengiriman ulang tidak menduplikasi.
- **Cursor** — penanda posisi terakhir sinkronisasi katalog.
- **Provisional receipt** — nomor struk lokal sebelum nomor legal Odoo.
- **Parity** — kesetaraan perilaku/fitur dengan POS frontend Odoo.
- **BFF** — *Backend for Frontend*; lapisan adaptor di depan Odoo.
- **Queue** — antrian pesan untuk pemrosesan asynchronous.
- **Middleware** — lapisan perantara (auth, rate limit, cache, routing).
- **Backpressure** — mekanisme menahan beban saat antrian penuh.
- **TPS** — transaksi per detik.
- **DLQ** — *Dead Letter Queue*; antrian untuk job yang gagal permanen.

---

## 20. Future: Scale-Up Architecture (Queue & Middleware)

> **Future feature.** Tidak dibangun di MVP, tetapi kontrak API dan desain sudah disiapkan agar bisa disisipkan tanpa mengubah client.

### 20.1 Target

- **100.000+ transaksi/hari**; burst **10–50 TPS**; p95 API < 300ms.
- Tidak ada order hilang; idempoten end-to-end.

### 20.2 Diagram target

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

### 20.3 Prinsip

- **API stateless** → horizontal scale.
- **Write path async**: client push → queue → worker → Odoo; respons cepat (`202`/`207`).
- **Idempoten end-to-end**: `client_uuid` + `Idempotency-Key` + dedup di queue.
- **Backpressure**: queue penuh → `429/503` + `Retry-After`; client backoff.
- **Cache** katalog di Redis/BFF; invalidasi via `write_date`.
- **Read replica** untuk laporan; primary untuk write.
- **Partisi** tabel order per bulan/outlet; arsip data lama.
- **Observability**: queue depth, lag, retry, DLQ.

### 20.4 Jalur migrasi

1. **MVP**: client → Odoo addon langsung.
2. Sisipkan **BFF (Rust)** di depan addon — kontrak tidak berubah.
3. Tambah **queue + worker**; addon menjadi consumer.
4. Ganti target worker ke **`pos-core` Rust + Postgres** bila siap; client tetap sama.

### 20.5 SLO awal

- Availability API 99.5%.
- Sync success > 99.9% dalam 5 menit.
- DLQ < 0.1%.

### 20.6 Catatan implementasi

- Odoo memproses transaksi per order; hindari lock panjang.
- Gunakan OCA `queue_job` untuk job di sisi Odoo.
- Monitor contention pada `pos.session` dan sequence.
- Batch insert order/lines; index `(outlet_id, created_at)` dan `client_uuid`.

---

## 21. Branding & Rebranding

**Nama kerja:** **TitikPOS** (domain `titikpos.com` / `.id` belum terpakai saat pengecekan awal). Brand bersifat sementara dan bisa diganti setelah rilis, dengan catatan teknis di bawah.

### 21.1 Prinsip

- Pisahkan **display brand** (nama, logo, warna) dari **technical identifier** (bundle ID, package name, schema, API path).
- Brand terpusat di satu sumber: `brand.ts` + CSS variables (`--brand`, `--brand-2`).
- Jangan hardcode nama brand di database, schema, API path, event, atau webhook.
- **App brand ≠ merchant brand**: "TitikPOS" adalah aplikasi; "Kopi Senja — Sudirman" adalah tenant/outlet (dari data).

### 21.2 Yang aman diganti setelah rilis

- Nama tampilan, logo, warna, copy, website, materi promosi.
- `productName` Tauri, title bar, halaman about, teks struk non-legal.
- Domain marketing + redirect.

### 21.3 Yang mahal / sensitif

| Item | Kenapa | Rekomendasi |
|---|---|---|
| Bundle ID / `applicationId` / bundle identifier | Tidak bisa diganti pada app yang sudah publish; ganti = app baru (rating/review/user hilang) | Netral: `id.co.<company>.pos` / `com.<company>.pos` |
| Deep link scheme, OAuth client, push keys, associated domains | Terikat ke app & store | Tentukan sekarang, hindari nama brand |
| Nama database/schema/API path/event/webhook | Migrasi & integrasi | Netral: `pos_*`, `/api/v1` |
| Email/support, kontrak, materi cetak | Operasional/legal | Siapkan alias & redirect |
| Merek dagang (DJKI), domain, sosial | Legal & marketing | Daftar hanya jika yakin dipakai 1–2 tahun |

### 21.4 Checklist rebranding

- [ ] Ganti token warna & logo (satu tempat).
- [ ] Ganti `productName`, title bar, halaman about.
- [ ] Ganti domain/email + redirect.
- [ ] Update store listing, screenshot, metadata.
- [ ] Update dokumen & materi marketing.
- [ ] **Jangan** ubah bundle ID kecuali rela merilis app baru.
- [ ] Cek merek/domain/sosial nama baru (DJKI, IG, TikTok).

### 21.5 Catatan multi-tenant

- Nama merchant/outlet selalu berasal dari data tenant, bukan hardcode di UI.
- Struk menampilkan brand merchant; aplikasi boleh menampilkan "via TitikPOS" secara halus.

---

## 22. Future: AI Assist (Useful Use Cases)

> **Post-MVP.** AI berperan sebagai **assistive layer** untuk manajer/support, bukan core transaksi. Tidak berada di jalur checkout maupun offline-first.

### 22.1 Prinsip

- Async/batch; tidak memblokir transaksi.
- Read-only untuk analitik; aksi tulis hanya lewat approval manusia.
- Tenant isolation, minimisasi PII, audit, dan budget biaya.
- Feature flag per tenant; bisa dimatikan tanpa memengaruhi POS.

### 22.2 Use case prioritas

| Prioritas | Use case | Nilai | Sumber data | Output |
|---|---|---|---|---|
| 1 | **Reporting copilot** | Manajer bertanya dengan bahasa natural, langsung dapat laporan/chart | Read replica + view allowlist | Ringkasan & grafik |
| 2 | **Anomaly & fraud alerts** | Deteksi diskon/void/refund tidak wajar & selisih kas | Transaksi, shift, audit log | Alert ke supervisor |
| 3 | **Forecast & auto-reorder** | Prediksi permintaan per SKU/outlet/jam | Histori penjualan + stok Odoo | Saran PO/transfer |
| 4 | **Smart product search** | Sinonim, typo, dan voice input di katalog | Katalog | Hasil pencarian lebih relevan |
| 5 | **Support assistant (RAG)** | Jawab pertanyaan SOP/troubleshooting kasir | Dokumen internal | Jawaban + link SOP |

### 22.3 Arsitektur

```
Manager UI ──► AI Service (async) ──► Read replica / feature store
                    │
                    ├─ LLM / embeddings (cloud atau self-host)
                    ├─ pgvector (embedding index)
                    ├─ guardrails (PII redaction, allowlist, cost)
                    └─ audit log
POS Core / Odoo (transaksi) ──► tidak punya dependency langsung ke AI
```

Catatan: AI service terpisah, queue async, cache, dan rate limit. Text-to-SQL hanya ke view allowlist; RAG memakai dokumen internal; model lokal untuk data sensitif.

### 22.4 Guardrails

- Tidak ada AI di jalur transaksi/offline.
- Tidak ada keputusan otonom untuk harga/diskon/void — harus approval.
- Tidak menghasilkan nomor fiskal/posting jurnal.
- Minimalisasi PII; redaksi sebelum dikirim ke model eksternal.
- Audit + budget token + fallback saat model gagal.

### 22.5 Roadmap AI

| Fase | Deliverable | Estimasi |
|---|---|---|
| AI-1 | Reporting copilot | 3–4 minggu |
| AI-2 | Anomaly & fraud alerts | 2–3 minggu |
| AI-3 | Forecast & auto-reorder | 3–4 minggu |
| AI-4 | Smart product search | 2 minggu |
| AI-5 | Support assistant (RAG) | 2 minggu |

### 22.6 Metrik

- Time-to-insight untuk laporan.
- Detection rate anomali/fraud & false positive.
- Forecast accuracy (MAPE).
- Search success rate.
- Penurunan tiket support.

### 22.7 Tech stack (future)

- LLM: cloud API atau self-host (vLLM/Ollama) untuk data sensitif.
- Embedding + `pgvector` (Postgres) / Redis.
- Text-to-SQL dengan allowlist & query budget.
- RAG: chunking dokumen internal + reranking.
- Observability: latency, token cost, akurasi, audit.
