# Glossary

**POS config** — Odoo `pos.config`; the register configuration a device is paired to.

**POS session / shift** — An Odoo `pos.session` opened for a POS config and closed after cash reconciliation.

**Device token** — Credential issued at pairing and stored in the OS keyring; sent as a bearer token to `/api/v1`.

**Pairing code** — One-time, time-limited code used to link a device to Odoo.

**Lease** — Odoo-side lock that blocks `/pos/ui` for a POS config while a TitikPOS device has an open session.

**Canonical API** — The `/api/v1` contract in `contract/openapi.yaml`; the only interface between client and backend.

**Outbox** — Local SQLite queue of order/return payloads waiting to sync.

**Needs review** — Sync state for an order rejected by Odoo; requires inspection and retry.

**Local provisional number** — Client-side order/receipt reference shown before Odoo returns legal numbers.

**sync_from_ui** — Odoo 20 POS method used by the addon to create synced orders.

**Order discount** — Whole-order percent or fixed rupiah discount distributed across lines; 20%+ requires a manager.

**Coupon** — Odoo-managed discount code with type, value, minimum subtotal, validity dates, and optional usage limit.

**Redemption** — One coupon usage record per order UUID, enforcing usage limits.

**Held order** — Local draft cart saved without sending data to Odoo.

**Cash movement** — Cash in/out or correction recorded during a shift and included in closing cash.

**Fiscal copy** — Printed receipt copy marked as fiscal, using the Odoo legal receipt number after sync.
