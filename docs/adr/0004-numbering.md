# ADR 0004: Local provisional numbers, Odoo legal numbers

- Status: Accepted
- Date: 2026-12-05

## Context

A POS must print a receipt while offline, but legal numbering and tax authority depend on the server. Allocating Odoo legal numbers locally would create gaps and conflicting fiscal references when devices sync out of order.

## Decision

The client issues local provisional numbers (`PRV-…` for checkouts, `HLD-…` for held drafts) that are never valid fiscal documents. Odoo remains authoritative for `pos.order.name` (order reference) and `pos.order.pos_reference` (receipt number). After a successful sync, the client stores and displays the server mapping and uses it for reprints.

Tax is always recomputed by Odoo; a mismatched client total is rejected with `PRICE_MISMATCH` rather than silently accepted. e-Faktur is a separate online, post-sync batch step.

## Consequences

- Offline sales can print immediately without consuming legal number sequences.
- A provisional receipt is not a fiscal copy; only the synced legal number is.
- Reprints must refresh order detail after sync to pick up the legal number.

## Implementation notes

- Local identifiers and server mapping: `apps/pos-client/src-tauri/src/db.rs`.
- Server mapping and number refresh: `odoo/addons/pos_sync_api/services/order_service.py`.
- Receipt display: `apps/pos-client/src/features/orders/OrderDetailScreen.tsx`.
- ESC/POS output: `apps/pos-client/src-tauri/src/escpos.rs`.
- The fiscal-copy reprint is a separate, clearly marked printout; it never reuses the provisional number as a legal number.
