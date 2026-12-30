# @cabici/api-client

Generated TypeScript client for the Cabici **v1** API, produced from the
OpenAPI schema that drf-spectacular serves at `/api/v1/schema/`
(Phase 2.2/2.7).

Phase 3 ships the scaffold only: the `generate` script and this package —
the generated `src/api.gen.ts` is committed once an app first consumes the
client (checklist 3.2), together with the CI contract test that keeps it in
sync with the served schema.

## Regenerate

```bash
pnpm --filter @cabici/api-client generate
```

This runs `bin/develop.py spectacular --file schema.yaml` from the repo root
(preferring `.venv/bin/python`) and then `openapi-typescript` over the result.
`schema.yaml` is a gitignored intermediate.

## Consume

```ts
import type { components } from '@cabici/api-client/src/api.gen'
```

All three apps (`manage`, `raceday`, `web`) are expected to talk to the API
through this package only — no hand-written API types (Phase 3 success
criterion).
