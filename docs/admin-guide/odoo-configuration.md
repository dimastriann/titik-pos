# Odoo Configuration

TitikPOS uses Odoo 20 CE as the system of record. The addon `pos_sync_api` exposes the canonical API and manages devices, coupons, sync audit logs, and access restrictions.

## Required Odoo setup

- **Point of Sale** installed.
- One `pos.config` per device, with a cash payment method and any non-cash methods used at the outlet.
- Products marked **Available in POS** with correct list price, taxes, categories, barcode/SKU, and optional image.
- A POS session opened for the device before syncing orders.
- The device user added to the POS manager group when manager actions are required.

## Product data

The catalog sync includes price, tax details, POS categories, customer-visible code/barcode, and a 128px product image as a data URL. If tax details are missing from the local cache, the client performs a full catalog sync and blocks checkout until details are complete.

## Coupons

Open **Point of Sale → Configuration → TitikPOS Coupons**.

Each coupon defines:

- Code and display name
- Discount type: percent or fixed amount
- Discount value
- Minimum subtotal
- Usage limit (`0` for unlimited)
- Valid-from / valid-until dates
- Company and active flag

Active coupons are returned by `/api/v1/config` and cached on the device. Usage is tracked through redemption records per `order_uuid`; exhausted coupons are rejected on sync.

## Multi-database staging/dev

Production usually runs one database per Odoo host, so leave **Database name** empty. If a
staging/dev server hosts several databases, set the optional database name in TitikPOS's pairing
screen or **Settings → Sync**. The client sends Odoo's `X-Odoo-Database` header on API requests
(including `/auth/pair` and `/health`).

Odoo's `dbfilter` still takes precedence: the selected database name must match an allowed
database for the request host. A host-based production `dbfilter` continues to pin one database;
`dbfilter = .*` accepts the client header but should only be used in controlled dev/staging.
After changing the database name for a paired device, pair the device again if its token belongs
to another database.

## Sync and audit

- Pairing, code generation, and unpair events are stored in `pos.sync.audit`.
- Synced orders record order-discount metadata in the Odoo internal note.
- Odoo rejects cashier devices that exceed the 20% order-discount limit.
- Refunds and shift closing are manager-only.

For local development setup, follow the repository's Odoo local setup guide (excluded from the public docs site).
