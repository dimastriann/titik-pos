# Release Process

## Versioning

Keep the version aligned across:

- root `package.json`
- `apps/pos-client/package.json`
- `apps/pos-client/src-tauri/Cargo.toml`
- `apps/pos-client/src-tauri/tauri.conf.json`

The Odoo addon version is declared in `odoo/addons/pos_sync_api/__manifest__.py` and reported by `/api/v1/health`.

## Checks before release

```bash
pnpm exec biome check .
pnpm --filter pos-client test
pnpm --filter pos-client build
cd apps/pos-client/src-tauri
cargo fmt --check
cargo clippy -- -D warnings
cargo test
```

For Odoo changes, run Ruff, `compileall`, and the addon tests against a disposable database/port.

## Build artifacts

Run the Tauri release build from `apps/pos-client`:

```bash
pnpm tauri build
```

The GitHub release workflow builds installers for supported desktop targets and uploads them to the release. Commit or tag only after checks pass.

## Signing and distribution

- The desktop Tauri updater is enabled (`bundle.createUpdaterArtifacts` + `tauri-plugin-updater`).
  The app checks `https://github.com/dimastriann/titik-pos/releases/latest/download/latest.json`
  from **Settings → About → Check for updates**.
- The updater signing public key is embedded in `tauri.conf.json`. Use the matching private key
  via repository secrets `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`
  (empty if the key has no password). The release workflow fails early if the private key is missing.
- `updaterJsonPreferNsis` selects the NSIS setup for Windows `latest.json`; MSI and NSIS signatures
  are both emitted. Keep the private key outside the repository and backed up.
- Windows/macOS code signing and macOS notarization are not yet configured (platform certificates
  are required). Updater artifacts are signed, but OS trust prompts remain until code signing is set up.
- End-to-end install/upgrade testing on clean machines is still pending.

Mobile builds (Android/iOS) are planned for Phase 6 and are not part of desktop releases yet.
