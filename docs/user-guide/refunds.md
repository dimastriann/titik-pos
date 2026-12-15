# Refunds & Voids

## Void an unsynced order

Orders that have not reached Odoo can be voided locally. Voiding removes the outbox payload so the order is not sent. Only unpaid or unsynced orders can be voided.

## Refund a synced order

Refunds require a POS manager.

1. Open **Orders** and select a synced order.
2. Choose **Refund**.
3. Select the full order or individual lines.
4. Enter an optional reason and confirm.
5. The refund request is saved locally and synced to Odoo through `/api/v1/sync/returns`.

Odoo creates a refund `pos.order` with negative lines. The refund appears in the local order detail and in daily report refund counts. A partial refund creates only the selected lines; the original order remains available.

## Sync failures

If a refund is rejected or the network is unavailable, it remains queued locally and can be retried from the order detail. Manager-only refund actions are also rejected by Odoo when the device user is not a POS manager.
