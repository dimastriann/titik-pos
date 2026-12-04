---
name: rust
description: Rust backend work for TitikPOS — Axum, SQLx, Tokio, PostgreSQL, Redis, idempotent APIs, migrations, and tests. Use when editing Rust code, `services/`, `Cargo.toml`, SQLx migrations, error handling, or OpenAPI generation.
---

# Rust — TitikPOS

## Context

- Target: `pos-core` service (future) or Rust BFF in front of Odoo.
- Stack: **Axum 0.8**, **Tokio**, **SQLx 0.8**, **PostgreSQL 17**, Redis.
- Contract-first: implementation follows `contract/openapi.yaml`.
- Own domain/persistence/sync/hardware logic here instead of duplicating it in React, unless the logic is purely UI and simpler there.

## Structure

```
services/pos-core/
  src/main.rs
  src/config.rs
  src/state.rs
  src/routes/
  src/handlers/
  src/services/
  src/repositories/
  src/models/
  src/error.rs
  migrations/
```

## Rules

- No `unwrap()`/`expect()` in request paths; map errors to typed responses.
- Use `thiserror` for domain errors, `anyhow` only at the edge/binary.
- Handlers validate input (`validator`/serde) and return canonical error JSON.
- Money = integer minor units (`i64`); never `f64` for totals.
- IDs = UUIDv7 from client for orders; server maps.
- Idempotency: unique `client_uuid`/`idempotency_key`; replay stored response.
- Transactions for order + lines + payments + outbox.
- Migrations via `sqlx migrate`; no manual schema edits.
- Config via env/figment; never hardcode secrets.
- Observability: `tracing` spans on handlers and DB calls.

## API

- `/api/v1` only; JSON; consistent error shape:
  `{ "error": { "code": "...", "message": "...", "details": {} } }`.
- OpenAPI generated with `utoipa`; keep it in sync with `contract/`.
- WebSocket/SSE for events; HTTP for commands.

## Checks (must pass)

```powershell
cargo fmt --check
cargo clippy -- -D warnings
cargo test
cargo build
```

## Testing

- Unit tests with `rstest`.
- Integration with `testcontainers` (Postgres).
- Snapshot API payloads with `insta` when useful.
- Test idempotent replay and transaction rollback.

## Definition of Done

- [ ] fmt, clippy, test, build pass.
- [ ] Contract updated + generated client/schema if endpoints change.
- [ ] Migration included and reversible.
- [ ] No secrets logged or stored.
- [ ] Docs/ADR updated for architectural changes.
