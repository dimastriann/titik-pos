# TitikPOS

Offline-first Point of Sale untuk **desktop & mobile** (Tauri 2) dengan **Odoo 20** sebagai system of record, serta jalur migrasi ke **backend Rust + PostgreSQL**.

> Status: **Phase 0/1** — fondasi, verifikasi Odoo 20, dan mockup UI. Belum production-ready.

## Highlights

- **Offline-first**: SQLite lokal + outbox + idempotency.
- **Satu codebase** Tauri 2 untuk desktop dan mobile.
- **Kontrak API kanonik** `/api/v1` — siap untuk Odoo addon maupun Rust core.
- **Odoo 20 verified**: `pos.order.sync_from_ui()`, `set_opening_control()`, `close_session_from_ui()`.
- **17 mockup UI** dengan tema marun (TitikPOS).

## Tech stack

| Layer | Teknologi |
|---|---|
| Client | Tauri 2, React 19, TypeScript, Vite, TanStack Query, Zustand, Tailwind v4 + shadcn/ui |
| Local DB | SQLite (Tauri plugin) |
| Backend (sekarang) | Odoo 20 CE, Python 3.12, PostgreSQL 17 |
| Backend (future) | Rust (Axum, SQLx, Redis) |
| Contract | OpenAPI 3.1 (`contract/`) |
| Tooling | pnpm, Biome (TS/JS), Ruff (Python), Vitest/Playwright, cargo fmt/clippy |

## Struktur repo

```
apps/pos-client/          # Tauri 2 + React client
contract/                 # OpenAPI + shared schema
odoo/addons/pos_sync_api/ # Odoo addon (menyusul)
docs/
  PLANNING.md             # system design + roadmap
  mockups/                # HTML/CSS + PNG mockup (17 view)
  odoo/                   # panduan setup lokal
scripts/                  # helper script
```

## Dokumentasi

- [Planning & System Design](docs/PLANNING.md)
- [Canonical API (OpenAPI)](contract/openapi.yaml)
- [UI Mockups](docs/mockups/index.html)
- [Odoo Local Setup](docs/odoo/LOCAL_SETUP.md)

## Quick start

### Lihat mockup

Buka `docs/mockups/index.html` di browser.

### Jalankan Odoo lokal

Ikuti [docs/odoo/LOCAL_SETUP.md](docs/odoo/LOCAL_SETUP.md). Ringkasnya:

```powershell
# venv + dependencies
& C:\Python312\python.exe -m venv C:\odoo-base\odoo20\venv
& C:\odoo-base\odoo20\venv\Scripts\python.exe -m pip install -r C:\odoo-base\odoo20\community\requirements.txt

# role + database + init (lihat docs/odoo/LOCAL_SETUP.md)

# start
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin -c C:\odoo-base\odoo20\odoo.conf
```

Buka `http://127.0.0.1:8069`.

### Jalankan client

```powershell
pnpm install
pnpm dev          # frontend saja (Vite)
pnpm tauri dev    # aplikasi desktop Tauri
```

Status backend di halaman awal memanggil `GET /api/v1/health` lewat Rust command
`backend_health`.

### Build & ukuran

- `apps/pos-client/src-tauri/target/` adalah cache build lokal (bisa 5–20GB), bukan ukuran aplikasi.
- Bersihkan dengan `cargo clean`; ukuran rilis dijaga lewat profile release (`opt-level = "z"`, LTO, `strip`, `panic = "abort"`).
- Windows memakai WebView2 `downloadBootstrapper`, bukan offline installer, agar installer tetap kecil.

## Workflow

Baca [AGENTS.md](AGENTS.md) dan [CONTRIBUTING.md](CONTRIBUTING.md):

- **Atomic commits** — satu perubahan logis per commit, commit sering.
- **Wajib lolos** lint, format, test, build sebelum commit.
- **Clean, efficient, safe** code dan best practices.
- Fitur dipecah menjadi commit kecil yang mudah di-trace/revert.
- **Tidak ada secret/PII** di repo publik.

## License

Belum ada lisensi (all rights reserved) sampai diputuskan. Jangan gunakan ulang tanpa izin.
