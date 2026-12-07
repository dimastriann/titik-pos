# Odoo 20 — Local Setup (TitikPOS)

Guide to running Odoo 20 Community for TitikPOS development.

## Prerequisites

- Python **3.12**
- PostgreSQL **17** (example here uses port **5433**)
- Odoo 20 Community source, e.g. `C:\odoo-base\odoo20\community`
- Git

## Paths used

| Item | Path |
|---|---|
| Odoo source | `C:\odoo-base\odoo20\community` |
| Venv | `C:\odoo-base\odoo20\venv` |
| Config | `C:\odoo-base\odoo20\odoo.conf` |
| Log | `C:\odoo-base\odoo20\logs\odoo.log` |
| Data | `C:\odoo-base\odoo20\data` |
| Addon project | `<repo>\odoo\addons` |

## 1. Venv + dependencies

```powershell
& C:\Python312\python.exe -m venv C:\odoo-base\odoo20\venv
& C:\odoo-base\odoo20\venv\Scripts\python.exe -m pip install --upgrade pip wheel setuptools
$env:Path = "C:\Program Files\PostgreSQL\17\bin;" + $env:Path
& C:\odoo-base\odoo20\venv\Scripts\python.exe -m pip install --no-cache-dir -r C:\odoo-base\odoo20\community\requirements.txt
```

> If pip fails due to cache permissions, use `--no-cache-dir`.

## 2. Config

Copy `docs/odoo/odoo.conf.example` to `C:\odoo-base\odoo20\odoo.conf`, then adjust the paths.
Do not commit `odoo.conf` (already in `.gitignore`).

## 3. Roles + database

> The DB helper script is local and **not committed**. Run the following commands
> (replace the password).

```powershell
$env:PGPASSWORD = "<password-postgres>"
psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -c "CREATE ROLE odoo20 WITH LOGIN CREATEDB PASSWORD '<password-odoo20>';"
psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -c "CREATE DATABASE titikpos OWNER odoo20;"
Remove-Item Env:PGPASSWORD
```

If the role/database already exists, use `ALTER ROLE ... PASSWORD '...'` and
`ALTER DATABASE titikpos OWNER TO odoo20;`.

Then initialize the module (demo data enabled):

```powershell
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf -d titikpos -i point_of_sale --stop-after-init
```

Without demo: add `--without-demo=all`.

## 4. Start

```powershell
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf
```

Open `http://127.0.0.1:8069` (bind to localhost only).

## 5. Demo customers

Seed 10 fake POS customers (`customer_rank > 0`, safe `@example.test` emails):

```powershell
Get-Content -Raw odoo\scripts\seed_demo_customers.py |
  & C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin shell -c C:\odoo-base\odoo20\odoo.conf -d titikpos --no-http
```

The script is idempotent: rerunning updates the same 10 records instead of duplicating them.

## Verified Odoo 20 POS methods

| Need | Method |
|---|---|
| Ingest order | `pos.order.sync_from_ui(orders)` |
| Create/update order | `pos.order._process_order(order, existing_order)` |
| Open session | `pos.config.open_session_if_not_opened()` / `open_ui()` |
| Set opening cash | `pos.session.set_opening_control(cashbox_value, notes)` |
| Close session | `pos.session.close_session_from_ui(payment_method_closing)` |
| Closing data | `pos.session.get_closing_control_data()` |
| Cash in/out | `pos.session.try_cash_in_out(type, amount, reason, partner_id)` |

`create_from_ui` has been removed in v20.

## Notes

- Initializing `point_of_sale` does not automatically create a `pos.config`. Create one via the Odoo
  UI or a seed script before testing client sync.
- `sync_from_ui` requires `session_id` (the server `pos.session` ID), not the client UUID.
- Idempotency: order `uuid`; drafts are updated, paid orders are ignored.

## Troubleshooting

- **Connection refused**: check `port` in `postgresql.conf` (example 5433) and the service.
- **No password supplied**: need `PGPASSWORD`/script; pg_hba uses `scram-sha-256`.
- **pip cache permission**: retry with `--no-cache-dir`.
- **Port 8069 in use**: stop the old Odoo process or change `http_port`.

## Security

- `odoo.conf`, passwords, tokens, and DB dumps must not enter the repo.
- Public repo: no PII or internal URLs.
