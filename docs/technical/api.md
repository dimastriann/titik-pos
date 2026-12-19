# Canonical API

All client/server communication uses JSON over `/api/v1`. The contract lives in [`contract/openapi.yaml`](https://github.com/dimastriann/titik-pos/blob/main/contract/openapi.yaml).

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/health` | Liveness and addon version |
| POST | `/api/v1/auth/pair` | Pair a device with a one-time code |
| GET | `/api/v1/config` | POS config, payment methods, permissions, coupons |
| GET | `/api/v1/catalog/products` | Catalog with incremental sync support |
| GET, POST | `/api/v1/customers` | Search and create customers |
| POST | `/api/v1/sync/orders` | Idempotent order push |
| POST | `/api/v1/sync/returns` | Idempotent refund push |
| GET | `/api/v1/sync/shifts/status` | Open/closed session and lease state |
| POST | `/api/v1/sync/shifts/open` | Open a shift |
| POST | `/api/v1/sync/shifts/close` | Close a shift with cash count |
| POST | `/api/v1/sync/shifts/cash` | Cash in/out and corrections |
| GET | `/api/v1/sync/shifts/history` | Recent sessions for the device |
| POST | `/api/v1/sync/heartbeat` | Session and lease heartbeat |

## Authentication

After pairing, requests send the device token as a bearer token. Pairing and health are unauthenticated. The token is stored in the OS keyring and never included in logs or backups.

## Multi-database selection

For multi-database Odoo deployments, the client can send the optional `X-Odoo-Database` header
(configured as **Database name** in TitikPOS settings). Odoo selects the database only when the
name matches its `dbfilter` for the request host; single-database production deployments leave
the header unset.

## Idempotency

Orders and returns carry a client-generated UUID. Repeating the same UUID returns the previously stored result instead of creating a duplicate. Order push is serialized per POS configuration in Odoo to protect `no_gap` receipt numbering.

## Errors

API errors use a stable `{ "error": { "code", "message", "details" } }` shape with HTTP status codes. Sync responses also include per-order result codes such as `PRICE_MISMATCH`, `STOCK_BLOCKED`, `SESSION_CLOSED`, `DISCOUNT_APPROVAL_REQUIRED`, `COUPON_USED`, `COUPON_INVALID`, `COUPON_MIN_SUBTOTAL`, `COUPON_MISMATCH`, and `SERVER_BUSY`.

## Validation

```bash
openapi-spec-validator contract/openapi.yaml
```

The contract is checked before commits and updated alongside client/server payload changes.
