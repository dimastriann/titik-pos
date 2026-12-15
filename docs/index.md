<div class="tp-hero" markdown>
# TitikPOS
<p>Offline-first Point of Sale for desktop and mobile. Tauri 2 + React on the client, Odoo 20 as the system of record, and a canonical <code>/api/v1</code> contract for future backends.</p>
<div class="tp-hero-actions">
<a href="user-guide/getting-started/">Start using TitikPOS</a>
<a class="tp-ghost" href="admin-guide/device-pairing/">Pair a device</a>
<a class="tp-ghost" href="technical/architecture/">Read the architecture</a>
</div>
</div>

<div class="tp-grid">
<a class="tp-card" href="user-guide/getting-started/">
<h3>User Guide</h3>
<p>Open a shift, sell, apply discounts and coupons, take payments, handle refunds, and close the register.</p>
</a>
<a class="tp-card" href="admin-guide/device-pairing/">
<h3>Admin Guide</h3>
<p>Pair devices, configure Odoo, manage roles, maintain coupons, and back up local data.</p>
</a>
<a class="tp-card" href="technical/architecture/">
<h3>Technical Docs</h3>
<p>Architecture, canonical API, Odoo sync, offline outbox, security, load testing, and releases.</p>
</a>
<a class="tp-card" href="reference/shortcuts/">
<h3>Reference</h3>
<p>Keyboard shortcuts, frequently asked questions, known limitations, and glossary.</p>
</a>
</div>

## What TitikPOS does

- **Offline-first transactions:** SQLite holds config, catalog, orders, payments, returns, and the outbox.
- **Odoo 20 system of record:** Orders are pushed idempotently to `pos.order.sync_from_ui`.
- **One device, one register:** Each pairing owns one `pos.config` and one active session.
- **Maroon and white UI:** Light and dark themes share the same brand palette.
- **Manager controls:** Discount approvals, refunds, voids, shift closing, settings, and reports are role-gated and enforced by Odoo.

## Quick links

- [Getting Started](user-guide/getting-started.md)
- [Selling, Discounts & Coupons](user-guide/selling.md)
- [Opening & Closing Shifts](user-guide/shifts.md)
- [Troubleshooting](user-guide/troubleshooting.md)
- [Canonical API](technical/api.md)
