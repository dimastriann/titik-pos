# ADR 0002: End-to-end idempotency with client-owned UUIDs

- Status: Accepted
- Date: 2026-12-05

## Context

An offline POS can retry the same order or refund many times: flaky network, retries after timeout, app restart, or duplicate outbox processing. Odoo must not create duplicate paid orders or duplicate refunds, and the client must not lose an order because a retry looked like a new request.

## Decision

The client generates a UUIDv7 for every order and every return before the first sync attempt and persists it in SQLite. That UUID is the idempotency key:

- Orders use the UUID as `pos.order.uuid`; Odoo 20 `pos.order.sync_from_ui()` ignores an already paid order with the same UUID.
- Returns use `titikpos_return_id` on the created refund order; repeated submissions return `duplicate` with the original refund result.
- Retries reuse the same locally persisted key. The client never regenerates a key for a pending outbox item.

The server returns an explicit `accepted`, `duplicate`, or `rejected` status per item so the client can reconcile locally.

## Consequences

- Duplicate submits are safe and cheap, but each request still carries the full payload.
- The client must keep the outbox row until it observes `accepted` or `duplicate`.
- Request timestamps, device info, and notes are metadata, not idempotency keys.

## Implementation notes

- Outbox/returns tables: `apps/pos-client/src-tauri/src/db.rs`.
- Order sync: `odoo/addons/pos_sync_api/services/order_service.py`.
- Refund sync: `odoo/addons/pos_sync_api/services/return_service.py`.
- Field `titikpos_return_id`: `odoo/addons/pos_sync_api/models/pos_order.py`.
- Idempotency tests: `odoo/addons/pos_sync_api/tests/test_api.py`.
