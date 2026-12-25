# Local Database

The desktop client keeps its offline state in a single SQLite database, `titikpos.db`, under the operating-system application data directory. WAL journaling and foreign keys are enabled on open.

The database is a local working copy and outbox; Odoo remains the system of record for synced orders, sessions, customers, and coupons.

## Tables

| Table | Purpose |
|---|---|
| `products` | Cached catalog with price (minor units), currency, tax IDs, cached tax details, category IDs/names, availability, `updated_at`, and a 128px image data URL |
| `app_meta` | Key/value settings and caches: server URL, database name, config cache, catalog cursor, customer cache, receipt sequence, printer profile, and customer-display state |
| `orders` | Local orders: UUID `id`, provisional number, status, totals in minor units, payment/change amounts, server IDs/references, sync error, optional `cart_snapshot`, note, customer, and order-discount metadata |
| `order_lines` | Order lines with product reference, name, quantity, unit price, tax IDs, line discount, subtotal/tax/total, and optional `server_line_id` for refunds |
| `order_payments` | Split payment rows with payment method ID, method type, amount, and optional reference |
| `outbox` | Pending order payloads keyed by `order_id`, with attempt count and last error; deleted when Odoo accepts the order or the order is voided |
| `returns` | Refund requests with order ID, reason, selected server line IDs, status, attempts, error, timestamps, and Odoo IDs/references |

### Order statuses

Orders can be `pending`, `synced`, `needs_review`, `held`, or `void`. Held orders are drafts stored in `orders` with a `cart_snapshot`; they do not have an outbox payload until checkout. Rejected orders keep their outbox payload so they can be retried from **Review**.

## Money and timestamps

- Amounts are stored as integer minor units (for IDR, rupiah; the currency's decimal places define the scale).
- Timestamps are stored as UTC strings in `YYYY-MM-DD HH:MM:SS` form.
- JSON columns (`tax_ids`, `taxes`, `category_ids`, `category_names`, `line_ids`, `cart_snapshot`) are serialized JSON arrays/objects.

## Migrations

On every open, the client creates missing tables with `CREATE TABLE IF NOT EXISTS` and then applies additive column migrations guarded by `PRAGMA table_info`. Existing rows receive defaults, so an older database can be opened after an app upgrade without a separate migration step. Schema changes should remain additive and backward-compatible within a release line.

## Backup and restore

- **Backup** runs SQLite `VACUUM INTO` and writes a timestamped file under the app data backups directory.
- **Restore** writes a `titikpos.db.restore_pending` marker. On the next application start, the database is replaced from the selected backup and stale `-wal`/`-shm` files are removed.
- Device tokens are not stored in SQLite; they live in the OS keyring. A database restore therefore keeps the existing device pairing.

See [Backup & Restore](../admin-guide/backup-restore.md) for operational steps.
