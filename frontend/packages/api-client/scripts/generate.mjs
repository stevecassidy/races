// Regenerate the TypeScript client from the live Django OpenAPI schema.
//
//   pnpm --filter @cabici/api-client generate
//
// Emits `schema.yaml` (intermediate, gitignored) from the `spectacular`
// management command, then `src/api.gen.ts` via openapi-typescript.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const repoRoot = path.resolve(pkgRoot, '..', '..', '..')
const schemaPath = path.join(pkgRoot, 'schema.yaml')

// Prefer the repo virtualenv so the Django command sees drf-spectacular.
const venvPython = path.join(repoRoot, '.venv', 'bin', 'python')
const python = existsSync(venvPython) ? venvPython : 'python'

execFileSync(
  python,
  [
    path.join(repoRoot, 'bin', 'develop.py'),
    'spectacular',
    // Same urlconf the schema view serves with, so the emitted paths carry
    // the /api/v1 prefix exactly once (SCHEMA_PATH_PREFIX_INSERT adds it).
    '--urlconf',
    'races.apps.cabici.api.urls',
    '--file',
    schemaPath,
  ],
  { cwd: repoRoot, stdio: 'inherit' }
)

mkdirSync(path.join(pkgRoot, 'src'), { recursive: true })
execFileSync(
  'pnpm',
  [
    'exec',
    'openapi-typescript',
    schemaPath,
    '--output',
    path.join(pkgRoot, 'src', 'api.gen.ts'),
  ],
  { cwd: pkgRoot, stdio: 'inherit' }
)

console.log(
  'Generated packages/api-client/src/api.gen.ts from the v1 OpenAPI schema.'
)
