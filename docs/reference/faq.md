# FAQ

## Does TitikPOS need internet to sell?

No. Catalog, customers, coupons, cart operations, held orders, checkout, and local reports work offline. Odoo sync resumes when the server is reachable.

## What happens if the same order syncs twice?

Odoo looks up the order UUID and returns the existing result. No duplicate order is created.

## Can a cashier apply a large discount?

Cashiers can apply order discounts up to 20%. Higher discounts require a POS manager. Odoo rejects over-limit discounts from non-manager devices.

## How do coupons work offline?

Coupons are cached with the device configuration. The client checks activity/dates/usage limits locally where possible and sends the coupon code with the order. Odoo validates it again and tracks redemption per order UUID. If a coupon is exhausted concurrently, the order is rejected with `COUPON_USED` and appears in Review.

## Why is a coupon still showing as available after use?

The config cache refreshes on config reload or app restart. Server-side redemption protection still prevents reuse.

## Can I use two devices on one POS configuration?

Each active device needs its own `pos.config`. A second active device cannot pair to the same config while the first holds the lease.

## Where is my data stored?

Locally in SQLite under the app data directory. Backups are created from **Settings → Data**. Odoo stores synced orders, sessions, coupons, and audit records.

## Does TitikPOS print receipts?

The current build generates ESC/POS receipt bytes, can spool them locally, and can send to a configured network printer profile. Direct USB/serial hardware validation is pending.

## Is mobile supported?

The codebase targets Tauri 2 desktop and mobile, but mobile builds are planned for Phase 6 and are not currently released.
