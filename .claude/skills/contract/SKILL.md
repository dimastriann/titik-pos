---
name: contract
description: Canonical TitikPOS API contract — OpenAPI 3.1, `/api/v1`, idempotency, error model, auth, pagination/cursor, and Odoo/Rust adapter compatibility. Use when editing `contract/`, endpoints, payloads, generated clients, or API docs.
---

# API Contract — TitikPOS

## Principles

- `contract/openapi.yaml` is the **source of truth**; client and backends follow it.
- Prefix `/api/v1`; JSON; consistent error shape.
- Client never depends on Odoo ORM/JSON-RPC specifics.
- The same contract must be implementable by an Odoo addon or a Rust service.

## Error model

```json
{ "error": { "code": "SESSION_CLOSED", "message": "...", "details": {} } }
```

Codes: `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION`, `IDEMPOTENCY_CONFLICT`,
`SESSION_CLOSED`, `PRICE_MISMATCH`, `STOCK_BLOCKED`, `RATE_LIMITED`, `SERVER_ERROR`.

## Auth

- `POST /auth/pair` → `device_token` (device-bound, hashed at rest).
- `POST /auth/login` → access + refresh tokens.
- `POST /auth/refresh` → rotate.
- Bearer token on all protected routes; HTTPS only.

## Sync semantics

- `POST /sync/orders` batch; `Idempotency-Key` per order equals client `uuid`.
- Same key + same body → replay response; same key + different body → `409`.
- Catalog delta: `GET /catalog/<entity>?since=<cursor>&limit=...`
  → `{ items, next_cursor, has_more }`; cursor is `(write_date, id)`.
- Tombstones: `active=false`.

## Versioning

- Additive changes within v1; breaking changes → `/api/v2` or new field with default.
- Include `schema_version` in sync payloads.
- Generate TypeScript client and Rust types from the spec; never hand-drift.

## Validation

- `openapi-spec-validator contract/openapi.yaml`.
- Contract tests (Schemathesis/Prism) for request/response.
- Golden payloads for order push and catalog delta.
- Error codes covered by tests.

## Definition of Done

- [ ] `openapi.yaml` updated and valid.
- [ ] Client/backends compile against generated types.
- [ ] Contract tests pass.
- [ ] Backward compatibility checked.
- [ ] Docs/changelog updated.
