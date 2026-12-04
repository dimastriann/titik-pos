# AGENTS.md — TitikPOS

Working rules for all agents/developers in this repo.

## Mission

Build **TitikPOS**: an offline-first POS for desktop & mobile (Tauri 2 + React/TypeScript), with an **Odoo 20** backend and a migration path to **Rust + PostgreSQL**.

## Non-negotiable

1. **Atomic commits** — one logical change per commit. Commit even small changes; don't pile many features into one commit.
2. **Lint, format, test, and build must pass before committing.** If a tool is not yet available, document why.
3. **Clean, efficient, safe code** that follows language/framework best practices.
4. **Slice features** into small commits that are easy to trace, revert, and fix.
5. **No secrets/PII** in the repo (especially since it is public).
6. **Offline-first must not depend on cloud/AI** in the transaction path.

## Commit workflow

1. Pick one small slice.
2. Implement + test.
3. Run all relevant checks.
4. Stage only the intended files.
5. Commit using **Conventional Commits**:
   - `feat(scope): ...`
   - `fix(scope): ...`
   - `refactor(scope): ...`
   - `test(scope): ...`
   - `docs: ...`
   - `chore: ...`
6. Push often; avoid piling up large commits.

Example:

```text
feat(odoo): add device pairing model
feat(odoo): expose /api/v1/health
docs(planning): record v20 sync_from_ui findings
docs(mockups): add customer display screen
```

## Checks before committing

> Update this section as the stack gets scaffolded.

| Area | Command |
|---|---|
| Odoo addon | `ruff check odoo/addons/pos_sync_api && ruff format --check odoo/addons/pos_sync_api`; `python -m compileall`; Odoo tests `--test-tags` |
| Client | `pnpm exec biome check . && pnpm --filter pos-client test && pnpm --filter pos-client build` |
| Rust | `cd apps/pos-client/src-tauri && cargo fmt --check && cargo clippy -- -D warnings && cargo test && cargo build` |
| Contract | `openapi-spec-validator contract/openapi.yaml`; Schemathesis/Prism |

Tooling: **Biome** for TypeScript/JavaScript, **Ruff** for Python (replacing ESLint/Prettier/Black/Flake8/isort).

If a check is not yet available, state in the commit/PR why it could not be run.

Run checks **without** auto-fix flags before committing (for example `pnpm exec biome check .`). Auto-fix runs can hide errors that CI will catch.

## Definition of Done

- [ ] Behavior is implemented and tested.
- [ ] Lint, format, test, and build pass.
- [ ] No secrets/PII.
- [ ] Documentation updated (`PLANNING.md`, ADR, README).
- [ ] Atomic commits with clear messages.

## Branch & PR

- `main` is kept stable.
- Work in `feat/...`, `fix/...`, `chore/...`, `docs/...`.
- Small, focused PRs; link issues when available.
- Preserve atomic commits; do not squash unless asked.

## Security

- Do not commit `.env`, `odoo.conf`, tokens, passwords, DB dumps, or customer data.
- Use `.env.example` / `docs/odoo/odoo.conf.example`.
- Public repo: no PII, internal URLs, or credentials.
- If a secret leaks: rotate immediately and clean the history.

## Architecture (brief)

- Canonical API `/api/v1`; the client does not talk directly to the Odoo ORM.
- Orders are idempotent with `uuid`; Odoo 20 uses `pos.order.sync_from_ui()`.
- 1 device = 1 `pos.config` = 1 `pos.session`.
- Numbering: local provisional + Odoo legal numbers.
- Details: [`docs/PLANNING.md`](docs/PLANNING.md).
- Put logic where it is cheapest and safest to own: persistence, sync, money rules, and hardware belong in Rust/Tauri commands or the Odoo backend; React renders UI and keeps presentation state. Keep lightweight UI-only logic in React when that is genuinely simpler ? decide per case, not by dogma.
