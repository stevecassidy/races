# Cabici frontend monorepo

Phase 3 of the [modernization plan](../MODERNIZATION_PLAN.md): one pnpm
workspace holding the three frontend apps and the shared packages.

```
frontend/
  package.json            # pnpm workspaces root (this directory)
  pnpm-workspace.yaml
  pnpm-lock.yaml
  tsconfig.base.json      # shared TS config, extended by every app
  eslint.config.js        # shared ESLint flat config
  .prettierrc             # shared Prettier config
  .nvmrc                  # Node major version (also `packageManager` in package.json)
  packages/
    api-client/           # GENERATED TS client for the v1 OpenAPI schema (3.2)
  apps/
    manage/               # management SPA (React 18 + Vite + TS + MUI) — Phase 4
    raceday/              # vendored race-day app (mounted at /raceday/)
    web/                  # Astro presentation site (React islands) — Phase 5
```

## Toolchain

- **Node 24**, pinned by `.nvmrc` and the `packageManager` field (corepack).
  With nvm: `nvm use` inside `frontend/`. With corepack: `corepack enable`.
- **pnpm 12** via the `packageManager` field — no separate install needed.

## Commands (from `frontend/`)

```bash
pnpm install                                  # all workspaces
pnpm --filter @cabici/manage dev              # dev server for one app
pnpm -r build                                 # production builds
pnpm test                                     # vitest across workspaces
pnpm lint && pnpm typecheck && pnpm format:check
pnpm --filter @cabici/api-client generate     # regenerate client from the schema
```

CI runs the same gates on `frontend/**` changes
(`.github/workflows/frontend-ci.yml`); the Python workflow skips them via
`paths-ignore`.
