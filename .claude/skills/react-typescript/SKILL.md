---
name: react-typescript
description: React 19 + TypeScript frontend work for TitikPOS — feature UI, TanStack Query, Zustand, Tailwind/shadcn, zod forms, i18n, and Vitest. Use when editing `apps/pos-client/src`, components, hooks, styles, state, or frontend tests.
---

# React + TypeScript — TitikPOS

## Stack

- React **19**, TypeScript **strict**, Vite.
- TanStack Query v5 (server cache), TanStack Router (or React Router), Zustand (local UI/cart).
- Tailwind v4 + shadcn/ui + Radix.
- zod + react-hook-form; i18next (`id`/`en`).
- Vitest + Testing Library; Playwright for E2E.

## Rules

- `strict: true`; no `any` (use `unknown` + narrowing). No non-null `!` unless proven.
- Feature folders: `features/catalog`, `features/cart`, `features/payment`, `features/sync`, etc.
- Components render; business logic lives in hooks/services/domain modules.
- Prefer Rust/backend for domain rules, persistence, sync, hardware, and money math when it is more optimal; React stays a thin renderer. Keep lightweight UI-only state/logic in React when it is genuinely simpler.
- Server state via TanStack Query; local UI/cart via Zustand; never duplicate.
- Money = integer minor units; format at the edge with `Intl.NumberFormat('id-ID')`.
- Dates via `date-fns`/`time`; no ad-hoc parsing.
- Touch-first: large hit targets, keyboard shortcuts on desktop, numpad.
- Accessibility: labels, focus states, keyboard navigation.
- i18n: no hardcoded user-facing strings in components.
- Never store tokens in localStorage; use Tauri secure storage via commands.
- Keep theme tokens in CSS variables (`--brand`, `--brand-2`).

## UI conventions

- Follow the existing POS layout: product grid + order summary.
- Reuse `docs/mockups/styles.css` tokens and patterns where relevant.
- Prefer composition over prop drilling; small focused components.
- Loading/empty/error states are mandatory.

## Checks (must pass)

```powershell
pnpm exec biome check .
pnpm --filter pos-client test
pnpm --filter pos-client build
```

Biome handles both lint and format; do not add ESLint/Prettier.

## Testing

- Unit/component: Vitest + Testing Library.
- E2E: Playwright against the Vite dev server; Tauri E2E via `tauri-driver`.
- Test offline states and sync status transitions.

## Definition of Done

- [ ] Lint/format/test/build pass.
- [ ] No `any`, no secrets.
- [ ] Loading/empty/error states handled.
- [ ] Accessible and responsive.
- [ ] Docs updated if behavior changes.
