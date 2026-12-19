# TitikPOS

Offline-first Point of Sale for **desktop & mobile** (Tauri 2) with **Odoo 20** as the system of record, plus a migration path to a **Rust + PostgreSQL backend**.

> Status: **Phase 2** — the Tauri client supports pairing, SQLite config/catalog caching, cart, local checkout + payment, order outbox, and idempotent push to Odoo.

## Highlights

- **Offline-first**: local SQLite + outbox + idempotency.
- **Single codebase** Tauri 2 for desktop and mobile.
- **Canonical API contract** `/api/v1` — ready for both the Odoo addon and the Rust core.
- **Odoo 20 verified**: `pos.order.sync_from_ui()`, `set_opening_control()`, `close_session_from_ui()`.
- **Phase 2 client**: pairing token in the OS keyring, config cache, SQLite catalog, search, cart, local checkout/payment + outbox.
- **19 UI mockups** with the maroon TitikPOS theme.

## Tech stack

| Layer | Technology |
|---|---|
| Client | Tauri 2, React 19, TypeScript, Vite, TanStack Query, Zustand, Tailwind v4 + shadcn/ui |
| Local DB | SQLite (rusqlite, bundled) |
| Backend (current) | Odoo 20 CE, Python 3.12, PostgreSQL 17 |
| Backend (future) | Rust (Axum, SQLx, Redis) |
| Contract | OpenAPI 3.1 (`contract/`) |
| Tooling | pnpm, Biome (TS/JS), Ruff (Python), Vitest + Testing Library, cargo fmt/clippy |

## Repo structure

```
apps/pos-client/          # Tauri 2 + React client
contract/                 # OpenAPI + shared schema
odoo/addons/pos_sync_api/ # Odoo addon
docs/
  PLANNING.md             # system design + roadmap
  mockups/                # HTML/CSS + PNG mockups (19 views)
  odoo/                   # local setup guide
scripts/                  # helper scripts
```

## Documentation

Public docs site: <https://dimastriann.github.io/titik-pos/>

- [User Guide](docs/user-guide/getting-started.md)
- [Admin Guide](docs/admin-guide/device-pairing.md)
- [Technical Docs](docs/technical/architecture.md)
- [Reference](docs/reference/shortcuts.md)
- [Canonical API (OpenAPI)](contract/openapi.yaml)

Internal/reference material (excluded from the published site):

- [Planning & System Design](docs/PLANNING.md)
- [Architecture Decision Records](docs/adr/README.md)
- [UI Mockups](docs/mockups/index.html)
- [Odoo Local Setup](docs/odoo/LOCAL_SETUP.md)

### Preview docs locally

```bash
pip install -r requirements-docs.txt
zensical serve
```

Build with strict validation using `zensical build --strict`.

## Quick start

### View the mockups

Open `docs/mockups/index.html` in a browser.

### Run Odoo locally

Follow [docs/odoo/LOCAL_SETUP.md](docs/odoo/LOCAL_SETUP.md). In short:

```powershell
# venv + dependencies
& C:\Python312\python.exe -m venv C:\odoo-base\odoo20\venv
& C:\odoo-base\odoo20\venv\Scripts\python.exe -m pip install -r C:\odoo-base\odoo20\community\requirements.txt

# role + database + init (see docs/odoo/LOCAL_SETUP.md)

# start
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf
```

Open `http://127.0.0.1:8069`.

### Run the client

```powershell
pnpm install
pnpm dev          # frontend only (Vite)
pnpm tauri dev    # Tauri desktop application
```

The backend status on the start page calls `GET /api/v1/health` via the Rust command
`backend_health`. The API base URL is configurable on the pairing screen and in
**Settings → Sync**, stored locally; non-local servers must use HTTPS.

Current client flow:

1. Enter the one-time pairing code from Odoo.
2. The device token is stored in the OS keyring (Windows: Credential Manager, service
   `id.titikpos.pos`, account `device_session`), not in localStorage.
3. Outlet config is cached; the product catalog is stored in SQLite
   (`%APPDATA%\id.titikpos.pos\titikpos.db` on Windows).
4. Products can be filtered by POS category and searched (name/SKU/barcode), with exact barcode/SKU matches preferred over partial text, then added to the local cart. Cached 128px product images are shown on product cards when available. Quantity and line discount use the same touch numpad as payment. A customer can be selected from an Odoo POS-style customer dialog backed by the cached customer list, or created directly in Odoo from the same dialog, and is carried into the order.
5. Checkout computes subtotal/tax/total, saves the order + lines + payments + outbox in a single SQLite transaction, then idempotently pushes to `/sync/orders`.
6. When the backend is down, the cached config + SQLite catalog + pending orders remain safe; sync is retried when back online.
7. During an active shift, the device holds a lease on the config; Odoo's `/pos/ui` is blocked for that config until the shift is closed or the lease expires.
8. The topbar keeps primary navigation compact; the right-side actions menu opens an Odoo-style grid with customer display, sync, settings, reports, cash in/out, shift, and forget-device actions.
9. The **Order** page shows a list of local orders, date/status filters, order search, order details, and sync retry. Orders can be **held as a local draft** (multiple orders), then resumed from the cart panel or the Order page; drafts do not send anything to Odoo until paid.
10. Odoo provides the **Point of Sale → Configuration → TitikPOS Devices** menu to monitor pairing, last seen, session, and device lease. Pairing success/failure, code generation, and unpair events are written to `pos.sync.audit`.
11. Desktop shortcuts: **F2** product search, **F3** order search, **F4** payment, **Esc** closes the topmost overlay or returns to POS.
12. Access follows the paired Odoo user: cashiers keep selling/payment access, while close shift, refund, void, settings, and reports are manager-only. Odoo independently rejects manager-only close-shift/refund API calls.

Not yet implemented: direct hardware printing. Coupons are managed in Odoo's **TitikPOS Coupons** list, cached with `/config`, applied as order discounts, and protected by usage limits with idempotent redemption records. Percentage and fixed-amount order discounts are supported with a 20% cashier limit; higher discounts require a POS manager, Odoo rejects over-limit discounts from non-manager devices, and the discount metadata is recorded in the Odoo order internal note. SQLite backup/restore-on-restart, daily sales reports with refund/void/review counts, manager-only shift history with CSV export, connectivity detection, retry with backoff, classified sync errors, and a dedicated `needs_review` screen support offline recovery. Line discounts are supported, applied before tax, and stored in the order payload. Receipts can be generated as ESC/POS byte streams and saved locally for spooling or manual testing; a printer adapter can consume these files later, and synced orders can print a marked fiscal copy using the Odoo legal receipt number. Payments can already be split across multiple methods (cash, bank/card/QRIS, pay-later, online) in a single order, and non-cash rows keep their transaction reference. General order notes are stored locally, shown on the receipt and customer display, and synced to `pos.order.general_customer_note`. Orders that have not reached Odoo can be voided locally (outbox removed); synced orders can be refunded through `/api/v1/sync/returns`, which creates an Odoo `pos.order` refund with negative lines; cashiers can refund the whole order or selected lines. Local drafts/holds do not use Odoo legal numbers; the `HLD-…` number is only a local identifier. A used pairing code can be regenerated via the device record in Odoo or the Odoo shell.

Numbers in Odoo 20:
- `pos.order.name` = **Order Ref** (e.g. `TitikPOS Dev - 000008`).
- `pos.order.pos_reference` = **Receipt Number** (e.g. `260-1-000008`, format `YY<device>-<config>-<seq>`).
- The client uses `PRV-…` as a provisional number before sync, then stores both Odoo numbers once the order is accepted. Open receipts automatically switch to the Odoo receipt number/order ref after sync.
- If the product cache does not yet have tax details (`taxes: []`), the client automatically performs a full catalog sync and blocks checkout until tax data is complete. Odoo also rejects an order before creating a record if the client total does not match Odoo's tax-calculated total.

### Build & size

- `apps/pos-client/src-tauri/target/` is a local build cache (can be 5–20 GB), not the application size.
- Clean it with `cargo clean`; release size is kept in check via the release profile (`opt-level = "z"`, LTO, `strip`, `panic = "abort"`).
- Windows uses the WebView2 `downloadBootstrapper`, not an offline installer, to keep the installer small.

## Test

```powershell
# React: unit + component + App integration (76 tests)
pnpm --filter pos-client test

# Tauri/Rust: SQLite + mock HTTP integration (33 tests, 1 keyring test ignored)
cd apps/pos-client/src-tauri
cargo test

# Contract: OpenAPI 3.1 validation
openapi-spec-validator contract/openapi.yaml

# Desktop E2E: WebdriverIO + embedded Tauri WebDriver against the real app and a mock Odoo API
# Run `pnpm --filter pos-client build` and `cargo build` in src-tauri first (debug profile)
pnpm --filter pos-client test:e2e

# Regenerate docs screenshots after UI changes
pnpm --filter pos-client screenshots

# Odoo: HttpCase API suite (27 tests: pair, auth, config, coupons, redemption, catalog, customers, order, discount, shift, returns)
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin `
  -c C:\odoo-base\odoo20\odoo.conf -d titikpos `
  --test-tags /pos_sync_api --stop-after-init --http-port=8071
```

```powershell
# k6: read-only API smoke
$env:VUS = "5"
$env:DURATION = "20s"
k6 run loadtest/pos-api.js
```

Odoo tests use the dev DB; stop the server on port 8069 first (or use a separate DB).
The Rust suite includes a core smoke test for the full lifecycle: pair, config/catalog, open
shift, offline checkout, order sync, refund, and close shift against SQLite + mock Odoo HTTP.
The desktop E2E smoke (`apps/pos-client/e2e/`) runs the real Tauri window through WebdriverIO +
the embedded Tauri WebDriver against a local mock Odoo server: pair, open shift, add product,
checkout while offline, sync, refund, and close shift; it also checks that forgetting the device
returns to the pairing screen. CI (`.github/workflows/ci.yml`) runs client, Rust, desktop E2E,
Odoo lint, and Odoo integration tests (Postgres + `odoo:20.0` Docker image).
Load-test scenarios and staging-only order-push usage are documented in
[`loadtest/README.md`](loadtest/README.md).

## Release

```powershell
# 1. match versions in package.json, Cargo.toml, and tauri.conf.json
# 2. commit, then:
git tag v0.1.0
git push origin v0.1.0
```

A `v*.*.*` tag triggers `.github/workflows/release.yml`: builds Windows x64, macOS
arm64/x64, and Linux x64, then uploads to a **draft** GitHub Release. The release contains
installers plus portable artifacts:

- Windows: MSI + NSIS setup + `TitikPOS-<version>-windows-x64-portable.zip`
- macOS: DMG + zipped `TitikPOS.app`
- Linux: deb/rpm + AppImage

Local Windows packaging:

```powershell
pnpm --filter pos-client tauri build --bundles nsis,msi
# portable zip: copy target/release/pos-client.exe as TitikPOS.exe, then zip it
```

Portable Windows still requires the WebView2 runtime (normally present on Windows 10/11).

### Updater and signing

The updater is enabled on desktop: Settings → About → **Check for updates** checks the GitHub
Release `latest.json` and can install and relaunch. `bundle.createUpdaterArtifacts` makes the
release workflow generate signed updater bundles (`.sig` files, `latest.json`) using
`TAURI_SIGNING_PRIVATE_KEY`; the matching public key is embedded in `tauri.conf.json`.

Add these GitHub repository secrets before creating a release tag:

- `TAURI_SIGNING_PRIVATE_KEY`: contents of the minisign private key generated with
  `pnpm --filter pos-client tauri signer generate -w ~/.tauri/titikpos.key`
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: empty if the key has no password

The release workflow fails early with a clear error when the private key secret is missing.
Keep the private key outside the repository and backed up; losing it prevents new updates for
existing installations.

OS code signing and macOS notarization are still pending platform certificates. Until then
release artifacts are signed for updater integrity but remain unsigned for Windows
SmartScreen/macOS Gatekeeper.

Mobile (Android/iOS) is not included in this workflow yet; the plan and blockers are in
`docs/PLANNING.md` Phase 6.

## Workflow

Read [AGENTS.md](AGENTS.md) and [CONTRIBUTING.md](CONTRIBUTING.md):

- **Atomic commits** — one logical change per commit, commit often.
- **Lint, format, test, and build must pass** before committing.
- **Clean, efficient, safe** code and best practices.
- Features are split into small commits that are easy to trace/revert.
- **No secrets/PII** in the public repo.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 TitikPOS contributors.

Note: `odoo/addons/pos_sync_api/__manifest__.py` uses `LGPL-3` because Odoo 20's license
field does not support MIT; the repo code still follows the MIT license above.
