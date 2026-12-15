# Odoo Sync

The `pos_sync_api` addon is the authoritative backend for TitikPOS. It wraps Odoo 20 POS models and exposes the canonical API.

## Order push

Orders are saved locally first, then sent to `POST /api/v1/sync/orders`. Odoo:

1. Resolves the device's `pos.config` and open `pos.session`.
2. Checks for an existing order by `uuid` and returns it for idempotent retries.
3. Validates the order payload and server-side rules.
4. Calls `pos.order.sync_from_ui()` to create the order and payments.
5. Records legal order/receipt numbers and returns them to the client.

Order push uses a PostgreSQL transaction-scoped advisory lock keyed by the POS configuration, so two devices cannot race the same `no_gap` sequence. If the sequence is still busy, Odoo returns `SERVER_BUSY` for a retry.

## Server-side validation

- **Session:** the POS session must be open for order push.
- **Discounts:** order discounts above 20% require a POS manager device; the original order discount metadata (type, value, reason, coupon code) is recorded in the Odoo internal note.
- **Coupons:** active/date/company checks, usage limit, minimum subtotal, and expected discount value are verified. Redemption rows are unique per `(coupon, order_uuid)`.
- **Refunds:** manager-only; Odoo creates refund orders with negative lines.
- **Shift close:** manager-only; closing uses a savepoint so a failed close does not leave partial cash corrections behind.
- **Catalog consistency:** tax details are required locally before checkout; if absent, the client forces a full catalog sync.

## Returns and shifts

- `POST /api/v1/sync/returns` mirrors order idempotency for refunds.
- Shift endpoints handle open, status, cash movements, close, and history.
- Heartbeats refresh the device lease and are throttled on read-only traffic to reduce database writes.

## Pairing and leases

Odoo stores devices with one-time pairing codes and a lease on the POS configuration. While a lease is active, Odoo's `/pos/ui` is blocked for that config until close or expiry.
