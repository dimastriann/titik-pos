---
name: odoo
description: Odoo 20 backend work for TitikPOS — addon `pos_sync_api`, REST controllers, POS orders/sessions, device pairing, catalog delta, and Odoo tests. Use when editing `odoo/`, Python, `pos.order`, `pos.session`, `sync_from_ui`, or Odoo security.
---

# Odoo 20 — TitikPOS

## Context

- Odoo **20.0 CE**, Python **3.12**, PostgreSQL **17**.
- Addon: `odoo/addons/pos_sync_api`. Never edit `community/` core.
- Canonical API: `/api/v1`. Client never calls ORM/JSON-RPC directly.
- 1 device = 1 `pos.config` = 1 `pos.session`.

## Verified v20 methods (do not guess)

| Need | Method | Source |
|---|---|---|
| Ingest order | `pos.order.sync_from_ui(orders)` | `addons/point_of_sale/models/pos_order.py:882` |
| Create/update order | `_process_order(order, existing_order)` | `pos_order.py:66` |
| Open session | `pos.config.open_session_if_not_opened()` / `open_ui()` | `models/pos_config.py:1027` |
| Set opening cash | `pos.session.set_opening_control(cashbox_value, notes)` | `models/pos_session.py:699` |
| Close session | `pos.session.close_session_from_ui(payment_method_closing)` | `pos_session.py:487` |
| Closing data | `pos.session.get_closing_control_data()` | `pos_session.py:574` |
| Cash in/out | `pos.session.try_cash_in_out(type, amount, reason, partner_id)` | `pos_session.py:770` |

`create_from_ui` does **not** exist in v20.

## Order payload mapping

`sync_from_ui` expects Odoo-shaped orders:

- `uuid` — client-generated idempotency key.
- `session_id` — **Odoo** `pos.session` id (map from client `session_uuid`).
- `lines` — ORM commands; include `product_id`, `qty`, `price_unit`, `discount`, `tax_ids`, `price_subtotal`, `price_subtotal_incl`.
- `payment_ids` — ORM commands with `payment_method_id`, `amount`, `name`.
- `amount_paid`, `amount_return`, `amount_tax`, `amount_total`.
- `partner_id`, `user_id`, `pricelist_id`, `fiscal_position_id`, `to_invoice`.

Build commands with `odoo.fields.Command` or `(0, 0, vals)`.

## Rules

- Use the ORM for `pos.order`, `pos.session`, `pos.payment`; never raw SQL.
- Keep `sync_from_ui` idempotency: draft by `uuid` is updated, paid is ignored. Add `pos_sync_inbox` for response replay/audit.
- If a session is closed, map to an open session for the same `pos.config` or return a clear error.
- Catalog delta: `write_date` cursor + `id` tie-breaker; whitelist fields; tombstone via `active=false`.
- Security CSV (v20): `security/ir.access.csv` (model `ir.access`), header `id,name,model_id,group_id/id,operation,domain`; `model_id` is the model name.
- On `auth='none'` routes, `request.env.user` is empty. Run `sync_from_ui` with the device user env: `env['pos.order'].with_user(device.user_id.id).sudo().env`.
- Session close: pass `payment_method_closing` keyed by payment method id (major units); `get_closing_control_data()` returns expected cash/bank.
- Routes: `@http.route(..., type='json', auth='none')` + Bearer device token; hash tokens at rest.
- Record rules: device user may only access its `pos.config`/session/orders.
- Do not expose admin RPC or JSON-RPC to the client.
- Addon lives in the repo; `odoo.conf` and secrets stay outside the repo.

## Addon structure

```
odoo/addons/pos_sync_api/
  __manifest__.py            # depends: point_of_sale
  controllers/api.py
  models/pos_sync_device.py
  models/pos_sync_inbox.py
  models/pos_sync_cursor.py
  services/catalog_service.py
  services/order_service.py
  services/session_service.py
  security/ir.access.csv
  security/security.xml
  tests/
```

## Local commands

```powershell
# lint/format
ruff check odoo/addons/pos_sync_api
ruff format --check odoo/addons/pos_sync_api

# syntax
& C:\odoo-base\odoo20\venv\Scripts\python.exe -m compileall odoo/addons/pos_sync_api

# init/upgrade module
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf -d titikpos -u pos_sync_api --stop-after-init

# tests
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf -d titikpos --test-tags /pos_sync_api --stop-after-init
```

## Definition of Done

- [ ] Module installs/upgrades cleanly.
- [ ] Idempotency and session mapping tested.
- [ ] No secrets in code/config.
- [ ] Security/record rules added.
- [ ] `PLANNING.md`/ADR updated if behavior changes.
