# TitikPOS

Offline-first Point of Sale untuk **desktop & mobile** (Tauri 2) dengan **Odoo 20** sebagai system of record, serta jalur migrasi ke **backend Rust + PostgreSQL**.

> Status: **Phase 2** — client Tauri sudah pairing, cache config/katalog SQLite, keranjang, checkout + pembayaran lokal, outbox order, dan push idempoten ke Odoo.

## Highlights

- **Offline-first**: SQLite lokal + outbox + idempotency.
- **Satu codebase** Tauri 2 untuk desktop dan mobile.
- **Kontrak API kanonik** `/api/v1` — siap untuk Odoo addon maupun Rust core.
- **Odoo 20 verified**: `pos.order.sync_from_ui()`, `set_opening_control()`, `close_session_from_ui()`.
- **Client Phase 2**: pairing token di OS keyring, cache config, katalog SQLite, pencarian, keranjang, checkout/payment lokal + outbox.
- **17 mockup UI** dengan tema marun (TitikPOS).

## Tech stack

| Layer | Teknologi |
|---|---|
| Client | Tauri 2, React 19, TypeScript, Vite, TanStack Query, Zustand, Tailwind v4 + shadcn/ui |
| Local DB | SQLite (rusqlite, bundled) |
| Backend (sekarang) | Odoo 20 CE, Python 3.12, PostgreSQL 17 |
| Backend (future) | Rust (Axum, SQLx, Redis) |
| Contract | OpenAPI 3.1 (`contract/`) |
| Tooling | pnpm, Biome (TS/JS), Ruff (Python), Vitest + Testing Library, cargo fmt/clippy |

## Struktur repo

```
apps/pos-client/          # Tauri 2 + React client
contract/                 # OpenAPI + shared schema
odoo/addons/pos_sync_api/ # Odoo addon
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

Alur client saat ini:

1. Masukkan kode pairing sekali pakai dari Odoo.
2. Token perangkat disimpan di OS keyring (Windows: Credential Manager, service
   `id.titikpos.pos`, account `device_session`), bukan di localStorage.
3. Config outlet di-cache; katalog produk disimpan di SQLite
   (`%APPDATA%\id.titikpos.pos\titikpos.db` di Windows).
4. Produk bisa dicari (nama/SKU/barcode) dan dimasukkan ke keranjang lokal.
5. Checkout menghitung subtotal/pajak/total, menyimpan order + lines + payments + outbox dalam satu transaksi SQLite, lalu push `/sync/orders` idempoten.
6. Saat backend mati, config cache + katalog SQLite + order pending tetap aman; sinkronisasi dicoba lagi saat online.
7. Selama shift aktif, perangkat memegang lease pada config; `/pos/ui` Odoo diblokir untuk config itu sampai shift ditutup atau lease kedaluwarsa.
8. Topbar menyediakan buka/tutup shift; banner menampilkan order pending dan tombol sinkronisasi.
9. Halaman **Order** menampilkan daftar order lokal, filter tanggal/status, search order, detail order, dan retry sinkronisasi. Order bisa **ditahan sebagai draft lokal** (multi-order), lalu dilanjutkan dari panel keranjang atau halaman Order; draft belum mengirim apa pun ke Odoo sampai dibayar.
10. Odoo menyediakan menu **Point of Sale → Configuration → TitikPOS Devices** untuk monitor pairing, last seen, session, dan lease perangkat.

Belum diimplementasikan: diskon, halaman retry untuk `needs_review`, cetak ESC/POS, dan antrean shift saat offline. Pembayaran sudah bisa dibagi ke beberapa metode (tunai + kartu/QRIS) dalam satu order. Draft/hold lokal tidak memakai nomor legal Odoo; nomor `HLD-…` hanya identifier lokal. Kode pairing yang sudah terpakai bisa dibuat ulang lewat record device di Odoo atau Odoo shell.

Nomor di Odoo 20:
- `pos.order.name` = **Order Ref** (mis. `TitikPOS Dev - 000008`).
- `pos.order.pos_reference` = **Receipt Number** (mis. `260-1-000008`, format `YY<device>-<config>-<seq>`).
- Client memakai `PRV-…` sebagai nomor provisional sebelum sync, lalu menyimpan kedua nomor Odoo setelah order diterima. Struk yang masih terbuka otomatis berganti ke receipt number/order ref Odoo setelah sinkronisasi.
- Jika cache produk belum punya detail pajak (`taxes: []`), client otomatis melakukan full sync katalog dan memblokir checkout sampai data pajak lengkap. Odoo juga menolak order sebelum membuat record jika total client tidak sama dengan total hitungan pajak Odoo.

### Build & ukuran

- `apps/pos-client/src-tauri/target/` adalah cache build lokal (bisa 5–20GB), bukan ukuran aplikasi.
- Bersihkan dengan `cargo clean`; ukuran rilis dijaga lewat profile release (`opt-level = "z"`, LTO, `strip`, `panic = "abort"`).
- Windows memakai WebView2 `downloadBootstrapper`, bukan offline installer, agar installer tetap kecil.

## Test

```powershell
# React: unit + component + App integration (23 test)
pnpm --filter pos-client test

# Tauri/Rust: SQLite + mock HTTP integration (10 test, 1 keyring test ignored)
cd apps/pos-client/src-tauri
cargo test

# Odoo: HttpCase API suite (12 test: pair, auth, config, catalog, order, shift, lease)
& C:\odoo-base\odoo20\venv\Scripts\python.exe C:\odoo-base\odoo20\community\odoo-bin `
  -c C:\odoo-base\odoo20\odoo.conf -d titikpos `
  --test-tags /pos_sync_api --stop-after-init --http-port=8071
```

Odoo tests memakai DB dev; hentikan server di port 8069 dulu (atau pakai DB terpisah).
Playwright E2E sengaja ditunda. CI (`.github/workflows/ci.yml`) menjalankan client,
Rust, dan lint Odoo; suite Odoo dijalankan lokal karena butuh runtime Odoo 20.

## Release

```powershell
# 1. samakan versi di package.json, Cargo.toml, dan tauri.conf.json
# 2. commit, lalu:
git tag v0.1.0
git push origin v0.1.0
```

Tag `v*.*.*` memicu `.github/workflows/release.yml`: build Windows x64, macOS
arm64/x64, dan Linux x64, lalu upload ke **draft** GitHub Release. Code signing /
notarization dan Tauri updater belum aktif; itu langkah berikutnya sebelum rilis
publik.

Mobile (Android/iOS) belum termasuk workflow ini; rencana dan blocker-nya ada di
`docs/PLANNING.md` Phase 6.

## Workflow

Baca [AGENTS.md](AGENTS.md) dan [CONTRIBUTING.md](CONTRIBUTING.md):

- **Atomic commits** — satu perubahan logis per commit, commit sering.
- **Wajib lolos** lint, format, test, build sebelum commit.
- **Clean, efficient, safe** code dan best practices.
- Fitur dipecah menjadi commit kecil yang mudah di-trace/revert.
- **Tidak ada secret/PII** di repo publik.

## License

MIT — lihat [LICENSE](LICENSE). Copyright (c) 2026 TitikPOS contributors.

Catatan: `odoo/addons/pos_sync_api/__manifest__.py` memakai `LGPL-3` karena field
license Odoo 20 tidak mendukung MIT; kode repo tetap mengikuti lisensi MIT di atas.
