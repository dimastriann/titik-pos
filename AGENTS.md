# AGENTS.md — TitikPOS

Aturan kerja untuk semua agent/developer di repo ini.

## Misi

Membangun **TitikPOS**: POS offline-first untuk desktop & mobile (Tauri 2 + React/TypeScript), backend **Odoo 20**, dengan jalur migrasi ke **Rust + PostgreSQL**.

## Non-negotiable

1. **Atomic commits** — satu perubahan logis per commit. Commit bahkan perubahan kecil; jangan menumpuk banyak fitur dalam satu commit.
2. **Lint, format, test, build wajib lolos sebelum commit.** Jika belum ada tool, dokumentasikan alasannya.
3. **Clean, efficient, safe code** dan mengikuti best practice bahasa/framework.
4. **Slice feature** menjadi commit kecil yang mudah ditelusuri, di-revert, dan di-fix.
5. **Tidak ada secret/PII** di repo (terutama karena publik).
6. **Offline-first tidak boleh bergantung pada cloud/AI** di jalur transaksi.

## Alur commit

1. Pilih satu slice kecil.
2. Implementasi + test.
3. Jalankan semua check yang relevan.
4. Stage hanya file yang dimaksud.
5. Commit dengan **Conventional Commits**:
   - `feat(scope): ...`
   - `fix(scope): ...`
   - `refactor(scope): ...`
   - `test(scope): ...`
   - `docs: ...`
   - `chore: ...`
6. Push sering; hindari commit besar yang menumpuk.

Contoh:

```text
feat(odoo): add device pairing model
feat(odoo): expose /api/v1/health
docs(planning): record v20 sync_from_ui findings
docs(mockups): add customer display screen
```

## Check sebelum commit

> Perbarui bagian ini saat stack mulai di-scaffold.

| Area | Perintah |
|---|---|
| Odoo addon | `ruff check odoo/addons/pos_sync_api && ruff format --check odoo/addons/pos_sync_api`; `python -m compileall`; Odoo tests `--test-tags` |
| Client | `pnpm exec biome check . && pnpm --filter pos-client test && pnpm --filter pos-client build` |
| Rust | `cd apps/pos-client/src-tauri && cargo fmt --check && cargo clippy -- -D warnings && cargo test && cargo build` |
| Contract | `openapi-spec-validator contract/openapi.yaml`; Schemathesis/Prism |

Tooling: **Biome** untuk TypeScript/JavaScript, **Ruff** untuk Python (menggantikan ESLint/Prettier/Black/Flake8/isort).

Jika sebuah check belum tersedia, tulis di commit/PR kenapa belum bisa dijalankan.

## Definition of Done

- [ ] Perilaku diimplementasi dan diuji.
- [ ] Lint, format, test, build lolos.
- [ ] Tidak ada secret/PII.
- [ ] Dokumentasi diperbarui (`PLANNING.md`, ADR, README).
- [ ] Commit atomik dengan pesan jelas.

## Branch & PR

- `main` dijaga stabil.
- Kerja di `feat/...`, `fix/...`, `chore/...`, `docs/...`.
- PR kecil & fokus; link issue bila ada.
- Pertahankan commit atomik; jangan squash kecuali diminta.

## Keamanan

- Jangan commit `.env`, `odoo.conf`, token, password, dump DB, atau data pelanggan.
- Gunakan `.env.example` / `docs/odoo/odoo.conf.example`.
- Repo publik: tidak boleh ada PII, URL internal, atau kredensial.
- Jika secret bocor: rotate segera dan bersihkan history.

## Arsitektur (ringkas)

- Canonical API `/api/v1`; client tidak berbicara langsung ke ORM Odoo.
- Order idempoten dengan `uuid`; Odoo 20 memakai `pos.order.sync_from_ui()`.
- 1 device = 1 `pos.config` = 1 `pos.session`.
- Penomoran: provisional lokal + nomor legal Odoo.
- Detail: [`docs/PLANNING.md`](docs/PLANNING.md).
