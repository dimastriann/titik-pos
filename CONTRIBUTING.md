# Contributing

Thanks for contributing to TitikPOS.

## Prerequisites

- Node.js 22+ and pnpm
- Rust stable
- Python 3.12+
- PostgreSQL 17
- Odoo 20 Community (see `docs/odoo/LOCAL_SETUP.md`)
- Biome (TS/JS) + Ruff (Python)

## Workflow

1. Create a branch: `feat/...`, `fix/...`, `docs/...`, `chore/...`.
2. Implement one small slice.
3. Run lint, format, tests, and build (Biome/Ruff/cargo).
4. Atomic commit (Conventional Commits).
5. Open a small PR and explain the changes + how to test.

## Mandatory rules

- **Atomic commit**: one logical change per commit.
- **All checks green** before committing.
- **Clean, efficient, safe** code.
- **Do not commit secrets/PII** (`.env`, `odoo.conf`, tokens, DB dumps, customer data).
- Update documentation when behavior/architecture changes.

Full details are in [AGENTS.md](AGENTS.md) and [docs/PLANNING.md](docs/PLANNING.md).

## Commit message

Use Conventional Commits:

```text
feat(odoo): add catalog delta endpoint
fix(client): handle offline token expiry
docs(mockups): add daily report screen
test(contract): validate order payload
chore(repo): add editorconfig
```

## PR checklist

- [ ] Changes are focused & small.
- [ ] Lint/format/test/build pass.
- [ ] No secrets/PII.
- [ ] Documentation updated.
- [ ] Verification steps explained.
