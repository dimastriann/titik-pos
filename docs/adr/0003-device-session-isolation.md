# ADR 0003: One device, one `pos.config`, one active session

- Status: Accepted
- Date: 2026-12-05

## Context

Offline orders carry a client-generated session UUID, not an Odoo `pos.session` ID. Two devices writing to the same Odoo point of sale would corrupt cash reconciliation and could produce duplicate legal numbering. Odoo's own POS UI must not silently open a session already owned by a TitikPOS device.

## Decision

A paired device owns exactly one `pos.config`, and that config allows only one active TitikPOS device. Opening a shift refreshes a short lease on the config; every authenticated request and heartbeat extends it. While the lease is active, Odoo's POS UI is blocked for that config. Closing a shift or expiring the lease releases the guard.

Odoo 20 access control uses `ir.access` domain restrictions (not `ir.rule`). Restrictions limit a device user to their own device, config, sessions, and orders; POS managers keep global visibility through the stored `titikpos_is_pos_manager` flag. Because API services use `sudo()`, they must also filter explicitly by `device.pos_config_id`.

Pairing success, pairing failure, pairing-code generation, and unpair events are appended to `pos.sync.audit` without storing tokens or pairing codes.

## Consequences

- Cross-outlet data access is denied both in the ORM and at the service query layer.
- A crashed client cannot permanently lock a config; the lease expires.
- Managers retain an unrestricted operational view.

## Implementation notes

- Device/lease model: `odoo/addons/pos_sync_api/models/pos_sync_device.py`.
- Config guard and device relation: `odoo/addons/pos_sync_api/models/pos_config.py`.
- Access restrictions: `odoo/addons/pos_sync_api/security/ir.access.csv`.
- Audit model: `odoo/addons/pos_sync_api/models/pos_sync_audit.py`.
- Session adapter: `odoo/addons/pos_sync_api/services/session_service.py`.
