---
name: quality
description: TitikPOS engineering quality rules — atomic commits, Conventional Commits, required lint/format/test/build checks, secret/PII safety, PR workflow, and definition of done. Use before committing, opening a PR, or reviewing changes.
---

# Quality — TitikPOS

## Non-negotiable

1. **Atomic commits**: one logical change per commit; commit small changes.
2. **Checks must pass** before commit: lint, format, test, build.
3. **Clean, efficient, safe** code; follow language/framework best practices.
4. **Slice features** into small, traceable, revertible commits.
5. **No secrets/PII** in the repo.

## Commit format

Conventional Commits:

```text
feat(odoo): add device pairing model
fix(client): handle offline token expiry
refactor(api): extract catalog cursor helper
test(contract): cover idempotent replay
docs(mockups): add daily report screen
chore(repo): add editorconfig
```

Only stage intended files. Never `git add -A` blindly.

## Checks

| Area | Command |
|---|---|
| Odoo | `ruff check odoo/addons/pos_sync_api && ruff format --check odoo/addons/pos_sync_api` + `python -m compileall` + Odoo `--test-tags` |
| Client | `pnpm exec biome check . && pnpm --filter pos-client test && pnpm --filter pos-client build` |
| Rust | `cd apps/pos-client/src-tauri && cargo fmt --check && cargo clippy -- -D warnings && cargo test && cargo build` |
| Contract | `openapi-spec-validator contract/openapi.yaml`; Schemathesis/Prism |

Tooling: Biome (TS/JS) and Ruff (Python).

If a check is unavailable, document why in the commit/PR.

Run checks **without** auto-fix flags before committing; auto-fix can hide errors that CI catches.

## When to split a commit

- Different layer (Odoo vs client vs contract).
- Different concern (feature vs refactor vs docs).
- Behavior change vs formatting-only.
- Data model vs UI.
- Bug fix vs test-only follow-up.

## Secrets & PII

- Never commit `.env`, `odoo.conf`, tokens, passwords, DB dumps, customer data.
- Use `.env.example` / `docs/odoo/odoo.conf.example`.
- Run a secret scan before pushing.
- If leaked: rotate immediately and clean history.

## PR

- Small, focused, linked issue.
- Describe change, verification, and risk.
- Keep atomic commits; avoid squash unless asked.

## Definition of Done

- [ ] Behavior implemented and tested.
- [ ] Lint/format/test/build pass.
- [ ] No secrets/PII.
- [ ] Docs/ADR updated.
- [ ] Atomic commits with clear messages.
