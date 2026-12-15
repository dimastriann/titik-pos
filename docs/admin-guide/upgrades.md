# Upgrades

## Odoo addon upgrade

When the addon introduces models, fields, views, or security rows, upgrade the module after pulling the code:

```bash
odoo-bin -c odoo.conf -d titikpos -u pos_sync_api --stop-after-init
```

Restart the Odoo server afterward. Controller-only and service-only changes still require a restart so Python processes load the new code.

## Client upgrade

- Match versions in `package.json`, `Cargo.toml`, and `tauri.conf.json`.
- Run the repository checks before building.
- Replace the installed app with the new installer or portable build.
- Local SQLite schema migrations run automatically when an older database opens.

## Compatibility checklist

1. Back up the local SQLite database.
2. Confirm the device has an open shift or can open one after upgrade.
3. Verify `/api/v1/health` reports the expected addon version.
4. Pairing/session tests can run locally against the dev database on a separate HTTP port.
5. For release builds, follow the [Release Process](../technical/release.md).
