---
name: tauri
description: Tauri 2 client work for TitikPOS — React UI in `apps/pos-client`, Rust commands, SQLite local mirror, offline sync engine, hardware adapters, and packaging. Use when editing `src-tauri/`, Tauri config, plugins, `invoke` commands, SQLite, printer/scanner, or offline behavior.
---

# Tauri 2 — TitikPOS

## Context

- App: `apps/pos-client` (React + TS + Vite) with `src-tauri` (Rust).
- Target: desktop (Windows/macOS/Linux) and mobile (Android/iOS).
- Offline-first: SQLite is the local source of truth; server sync is background.

## Structure

```
apps/pos-client/
  src/                      # React features
  src-tauri/
    src/
      commands/             # #[tauri::command]
      db/                   # SQLite + migrations
      sync/                 # pull/push, retry, backoff
      hardware/             # ESC/POS, scanner, drawer, scale
    capabilities/
    tauri.conf.json
```

## Rules

- Use typed `invoke` wrappers; never scatter raw `invoke("...")` strings.
- Local writes are transactional: order + lines + payments + outbox in one SQLite transaction.
- Client-generated UUIDv7 for orders; server is idempotent.
- Sync engine states: `idle → pulling → pushing → backoff → needs_review`.
- Never block checkout on network. Print receipt after local commit.
- Secrets/tokens in `stronghold`/OS keyring, never in JS/localStorage.
- Hardware behind traits; provide mock implementations for dev/test.
- Heavy/stateful logic (DB, sync, money, hardware) belongs in Rust commands; React sends intents and renders results. Use frontend logic only when it is clearly simpler.
- Respect Tauri capabilities/permissions; keep CSP strict; no remote content.
- Desktop/mobile differences behind `#[cfg(desktop)]` / `#[cfg(mobile)]`.

## Local data

- Mirror catalog (products, prices, taxes, customers) with `updated_at`.
- Outbox table for pending orders/jobs.
- `sync_cursor` per entity; `receipt_seq` per device.
- WAL mode; backup/export path documented.

## Checks (must pass)

```powershell
pnpm exec biome check .
pnpm --filter pos-client test
pnpm --filter pos-client build
# if Rust code changed (from apps/pos-client/src-tauri):
cargo fmt --check
cargo clippy -- -D warnings
cargo test
cargo build
```

## Packaging

- Desktop: MSI/NSIS, DMG, AppImage; code signing + updater manifest.
- Mobile: Play Store/App Store, Bluetooth printer, camera scanner.
- Update `productName` freely; keep `identifier` stable (rebrand-safe).

## Definition of Done

- [ ] Works offline (airplane mode) for the changed flow.
- [ ] No secret in JS/repo.
- [ ] Typed command + tests.
- [ ] Sync/retry behavior verified.
- [ ] Docs/ADR updated if architecture changes.
