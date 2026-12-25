# Changelog

Notable public changes to TitikPOS. Full release notes for each version are linked below.

## Unreleased

- Automatic backup rotation: daily startup backup, pre-restore backup, and pre-update backup (keeps newest 7 `titikpos-auto-*` backups); manual backups are never pruned.
- **Export diagnostics** on the Data screen: local JSON support report with app version, platform, local order/outbox counts, sync error codes, and printer profile summary; no tokens, customer data, or printer hosts.
- App version in Settings → About is derived from `package.json` via Vite `__APP_VERSION__`; `pnpm check:versions` and CI/release checks keep root/client/Tauri/Cargo versions in sync.
- Documentation: SQLite database reference and changelog pages.

## v0.1.1

- Optional **Database name** setting for multi-database staging/dev Odoo servers, sent via `X-Odoo-Database` on API requests.
- CI contract validation for `contract/openapi.yaml`.
- Real application screenshots in the user guide.
- Multi-config k6 load-test support (`DEVICE_TOKENS`) and disposable seed script.
- Verification: 76 React tests, 33 Rust tests (+1 ignored keyring test), 27 Odoo integration tests, desktop E2E, contract validation.

[Full release notes v0.1.1](../releases/v0.1.1.md)

## v0.1.0

Initial public release.

- Offline-first Tauri 2 + React 19 POS client with SQLite mirror and sync outbox.
- Odoo 20 backend addon with canonical `/api/v1` API, device pairing, idempotent order/refund sync, and cash sessions.
- Cart, line/order discounts with manager approval, Odoo-managed coupons, split payments, customers, hold/resume, receipts, refunds, daily reports, and backups.
- Desktop E2E smoke test, Odoo integration CI, Zensical documentation site, and signed updater artifacts with GitHub Release `latest.json`.

[Full release notes v0.1.0](../releases/v0.1.0.md)
