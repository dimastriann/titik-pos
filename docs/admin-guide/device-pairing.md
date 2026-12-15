# Device Pairing

Pairing links one Tauri device to one Odoo `pos.config` with a one-time code.

## Before pairing

- Each active device needs its own `pos.config`.
- The Odoo user assigned to the device should be a POS user; use a POS manager for full access.
- The device needs network access to the Odoo server for initial pairing and catalog sync.

## Pair

1. In Odoo, open **Point of Sale → Configuration → TitikPOS Devices**.
2. Generate a pairing code on the device record.
3. In TitikPOS, enter the server URL and pairing code.
4. A successful pairing stores the device token in the OS keyring and stores the config locally.

A pairing code is single-use and expires after one hour by default. A second active device cannot be paired to the same POS configuration.

## Lease behavior

While a shift is open, the device holds a lease on the POS configuration. Odoo's `/pos/ui` is blocked for that config until the shift closes or the lease expires. Heartbeats and device requests refresh the lease; repeated read-only requests are throttled to avoid write contention.

## Unpair or replace

Use **Forget device** in TitikPOS to clear the local token, or **Unpair** on the Odoo device record. For a replacement device, unpair the old device or create a new POS configuration and pairing code.
