# Offline & Outbox

TitikPOS is offline-first in the transaction path. A sale must complete without cloud or AI dependencies.

## Local state

SQLite stores:

- Device session metadata, cached config, permissions, and coupons
- Products, categories, tax details, and cached images
- Customers
- Orders, lines, payments, and discounts
- Held orders and notes
- Outbox payloads for orders and returns
- Local cash movements, shifts, and reports

## Checkout transaction

Checkout writes the order, lines, payments, and an outbox payload in one SQLite transaction. After commit, the UI shows the order immediately. The sync engine pushes the outbox in the background.

## Sync lifecycle

1. **Pending:** outbox row waits for connectivity.
2. **Synced:** Odoo accepts the order; local rows store the Odoo ID and legal numbers.
3. **Needs review:** Odoo rejects the order; the reason is shown in **Review** and can be retried.
4. **Voided:** an unsynced order can be voided locally and its outbox payload removed.

Sync runs on app start, after checkout, periodically in the background, and on manual retry. Failures use retry with backoff; the outbox is never dropped on a transient network error.

## Offline boundaries

- Selling, holding, and local reporting keep working offline.
- Shift open can continue offline if Odoo is unreachable; reconciliation happens when the connection returns.
- Refunds require the original synced order and manager permission; they queue in the returns outbox.
- Catalog and coupon changes arrive on the next successful config/catalog sync.

See [Troubleshooting](../user-guide/troubleshooting.md) for rejected order codes.
