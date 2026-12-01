# Contributing

Terima kasih sudah berkontribusi ke TitikPOS.

## Prasyarat

- Node.js 22+ dan pnpm
- Rust stable
- Python 3.12+
- PostgreSQL 17
- Odoo 20 Community (lihat `docs/odoo/LOCAL_SETUP.md`)
- Biome (TS/JS) + Ruff (Python)

## Alur kerja

1. Buat branch: `feat/...`, `fix/...`, `docs/...`, `chore/...`.
2. Implementasi satu slice kecil.
3. Jalankan lint, format, test, build (Biome/Ruff/cargo).
4. Commit atomik (Conventional Commits).
5. Buka PR kecil dan jelaskan perubahan + cara test.

## Aturan wajib

- **Atomic commit**: satu perubahan logis per commit.
- **Semua check hijau** sebelum commit.
- **Clean, efficient, safe** code.
- **Jangan commit secret/PII** (`.env`, `odoo.conf`, token, dump DB, data pelanggan).
- Perbarui dokumentasi bila perilaku/arsitektur berubah.

Detail lengkap ada di [AGENTS.md](AGENTS.md) dan [docs/PLANNING.md](docs/PLANNING.md).

## Commit message

Gunakan Conventional Commits:

```text
feat(odoo): add catalog delta endpoint
fix(client): handle offline token expiry
docs(mockups): add daily report screen
test(contract): validate order payload
chore(repo): add editorconfig
```

## PR checklist

- [ ] Perubahan fokus & kecil.
- [ ] Lint/format/test/build lolos.
- [ ] Tidak ada secret/PII.
- [ ] Dokumentasi diperbarui.
- [ ] Cara verifikasi dijelaskan.
