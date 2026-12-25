# Backup & Restore

TitikPOS stores local state in SQLite on each device. Backups are local files and are never uploaded automatically.

## Create a backup

1. Open **Settings → Data**.
2. Choose **Back up now**.
3. The app writes a timestamped `.db` file using SQLite `VACUUM INTO`.
4. Keep the path shown in the confirmation message.

Back up before upgrades, device handover, or major configuration changes.

## Automatic backups

TitikPOS also creates automatic backups named `titikpos-auto-*.db` in the same backup folder:

- On the first application start each UTC day.
- Before a restore is scheduled, so the current local state is preserved.
- Before installing an app update; if this backup fails, the update does not start.

The newest **7 automatic backups** are kept and older automatic backups are removed. Manual backups (`titikpos-*.db`) are never removed automatically. A backup selected for restore is protected from rotation.

For isolated test or portable runs, setting `TITIKPOS_DATA_DIR` also moves the `backups` folder under that directory.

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
