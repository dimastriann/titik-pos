# ADR 0001: Canonical `/api/v1` contract

- Status: Accepted
- Date: 2026-12-05

## Context

The Tauri client must work offline and must not depend on Odoo internals. Odoo's ORM/JSON-RPC surface changes between versions and is not a stable boundary for a desktop/mobile client. A future Rust/PostgreSQL backend or BFF should be able to replace Odoo without rewriting the client.

## Decision

All client-server communication goes through the canonical REST contract under `/api/v1`, defined in `contract/openapi.yaml`. The Odoo addon `pos_sync_api` is an adapter that implements that contract; the client never calls Odoo ORM directly.

The contract is the source of truth for paths, payloads, error codes, auth, and pagination. Bearer device tokens authenticate requests. Errors use a stable `{ error: { code, message, details } }` shape so the client can classify failures without parsing Odoo messages.

## Consequences

- Adding an endpoint requires a contract change first, then matching Odoo and client implementations.
- Odoo-specific names may appear inside adapter code but not in client models.
- The client can later target a Rust backend or BFF by changing only the transport layer.

## Implementation notes

- Contract: `contract/openapi.yaml`.
- Odoo adapter: `odoo/addons/pos_sync_api/controllers/api.py` and `odoo/addons/pos_sync_api/services/`.
- Client transport: `apps/pos-client/src-tauri/src/api.rs`.
- Tauri commands expose the transport to React through `apps/pos-client/src/lib/api.ts`.
