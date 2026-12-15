# Known Limitations

## Current limitations

- **Hardware validation pending:** ESC/POS network printing is implemented, but direct USB/serial printer, cash drawer, and barcode scanner validation is not complete.
- **Receipts:** product images are not printed on order lines, matching Odoo receipt behavior. Fiscal copy printing is marked and available for synced orders.
- **Offline catalog:** new products, prices, taxes, and coupons require sync with Odoo; offline price edits are not supported.
- **Coupon cache refresh:** `used_count` in the cached config can be stale until reload or restart; Odoo still enforces usage limits at sync time.
- **Returns:** refunds target synced orders and queue for online sync; offline-only refunds are not available.
- **One register per device:** pairing is one active device per `pos.config`.
- **Multi-config load test:** local load baselines cover a single config; a worker-enabled multi-config production run is still pending.
- **e-Faktur:** scope, tax, and output format are not finalized.
- **Mobile:** Tauri mobile builds are planned for Phase 6.
- **Release:** code signing, notarization, Tauri updater, and clean-machine end-to-end install tests are not yet configured.
- **Docs language:** the public docs are currently English; Indonesian UI strings are available in the app.
