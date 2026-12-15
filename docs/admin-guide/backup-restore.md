# Backup & Restore

TitikPOS stores local state in SQLite on each device. Backups are local files and are never uploaded automatically.

## Create a backup

1. Open **Settings → Data**.
2. Choose **Back up now**.
3. The app writes a timestamped `.db` file using SQLite `VACUUM INTO`.
4. Keep the path shown in the confirmation message.

Back up before upgrades, device handover, or major configuration changes.

## Restore a backup

1. Open **Settings → Data**.
2. Select a backup from the list and choose **Restore**.
3. The restore is scheduled and applied on the next application start.
4. Restart TitikPOS.

The restore marker is stored beside the database. On startup, the app replaces the database from the selected backup and clears stale SQLite WAL/SHM files.

## Recovery notes

- Pending orders that were never synced exist only in the local backup.
- Restoring an older backup may reintroduce orders that were already synced; Odoo idempotency prevents duplicate order creation by UUID.
- Device tokens live in the OS keyring, not in the SQLite backup. Re-pair if the keyring entry is removed.
