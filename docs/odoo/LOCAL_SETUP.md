# Odoo 20 — Local Setup (TitikPOS)

Panduan menjalankan Odoo 20 Community untuk development TitikPOS.

## Prasyarat

- Python **3.12**
- PostgreSQL **17** (contoh di sini port **5433**)
- Odoo 20 Community source, mis. `C:\odoo-base\odoo20\community`
- Git

## Path yang dipakai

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

> Jika pip gagal karena permission cache, pakai `--no-cache-dir`.

## 2. Config

Salin `docs/odoo/odoo.conf.example` ke `C:\odoo-base\odoo20\odoo.conf`, lalu sesuaikan path.
Jangan commit `odoo.conf` (sudah di `.gitignore`).

## 3. Role + database

> Script helper DB bersifat lokal dan **tidak di-commit**. Jalankan perintah berikut
> (ganti password).

```powershell
$env:PGPASSWORD = "<password-postgres>"
psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -c "CREATE ROLE odoo20 WITH LOGIN CREATEDB PASSWORD '<password-odoo20>';"
psql -h 127.0.0.1 -p 5433 -U postgres -d postgres -c "CREATE DATABASE titikpos OWNER odoo20;"
Remove-Item Env:PGPASSWORD
```

Jika role/database sudah ada, gunakan `ALTER ROLE ... PASSWORD '...'` dan
`ALTER DATABASE titikpos OWNER TO odoo20;`.

Lalu inisialisasi modul (demo data aktif):

```powershell
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf -d titikpos -i point_of_sale --stop-after-init
```

Tanpa demo: tambahkan `--without-demo=all`.

## 4. Start

```powershell
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf
```

Buka `http://127.0.0.1:8069` (bind localhost saja).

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

`create_from_ui` sudah dihapus di v20.

## Catatan

- Inisialisasi `point_of_sale` tidak otomatis membuat `pos.config`. Buat lewat UI
  Odoo atau seed script sebelum menguji sync client.
- `sync_from_ui` membutuhkan `session_id` (ID `pos.session` server), bukan UUID client.
- Idempotency: order `uuid`; draft di-update, paid diabaikan.

## Troubleshooting

- **Connection refused**: cek `port` di `postgresql.conf` (contoh 5433) dan service.
- **No password supplied**: butuh `PGPASSWORD`/script; pg_hba memakai `scram-sha-256`.
- **pip permission cache**: ulangi dengan `--no-cache-dir`.
- **Port 8069 dipakai**: hentikan proses Odoo lama atau ubah `http_port`.

## Keamanan

- `odoo.conf`, password, token, dan dump DB tidak boleh masuk repo.
- Repo publik: tidak ada PII atau URL internal.
