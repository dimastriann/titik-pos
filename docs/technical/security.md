# Security

## Transport and pairing

- Non-local servers must use HTTPS.
- Pairing codes are one-time and time-limited.
- Device tokens are stored in the OS keyring, not in SQLite, source code, or backups.
- Tokens are sent only as bearer credentials to the paired Odoo server.

## Authorization

- Odoo groups determine manager permissions; `/config` exposes the effective permission flags for UI gating.
- Server-side checks enforce manager-only close, refund, and cash movement, plus the 20% discount threshold for non-managers.
- Device requests are scoped to the paired company and `pos.config`.

## Data protection

- Do not commit `.env`, `odoo.conf`, tokens, passwords, database dumps, or customer data.
- Public repository content must contain no PII, internal URLs, or credentials.
- Rotate any leaked credential immediately and clean history.
- Backups stay on the local device; logs and audit records should not contain secrets.

## Auditability

- Device pairing, code generation, and unpair events are logged in Odoo.
- Order discounts (including coupon codes) are recorded in order metadata / internal notes.
- Coupon redemptions are stored per order UUID.

See [Roles & Permissions](../admin-guide/roles.md) and [API](api.md#authentication).
