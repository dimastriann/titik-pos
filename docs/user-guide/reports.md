# Reports & Backup

![TitikPOS daily report screen](../assets/screenshots/reports.png)

The **Data** screen is available to POS managers from the actions menu.

## Daily report

Choose a date to view:

- Orders, sales, discounts, tax, and total
- Refunds, voids, orders needing review, and pending orders
- Payment totals by method
- Top products by sales total

Use **Export CSV** to save the report to the Downloads folder. The CSV contains summary, payment, and product sections and opens in spreadsheet applications with UTF-8 support.

## Diagnostics export

Use **Export diagnostics** on the **Data** screen to save a JSON support report to the Downloads folder. It includes the app version, platform, paired state, printer profile summary, database size, order/return status counts, sync error codes, and outbox size.

Device tokens, customer data, and printer network hosts are not included. The file stays on the device and is never uploaded automatically; share it only when requested by support.

## Shift history

The shift history table lists recent sessions for the device's POS configuration: session name, cashier, period, order count, sales, closing cash, and cash difference.

## Backup and restore

Local SQLite backups are available in **Settings → Data**:

- **Back up now** writes a timestamped manual database copy to the local backup directory.
- **Restore** first saves an automatic backup of current state, then schedules the selected backup for restore on the next application start.
- Automatic backups are created once per day on first start, before restore, and before installing an app update; the newest 7 automatic backups are kept while manual backups are never removed automatically.
- Backup files stay on the device; they are not uploaded to Odoo or GitHub.

For operational backup policy and recovery steps, see the [Backup & Restore guide](../admin-guide/backup-restore.md).
