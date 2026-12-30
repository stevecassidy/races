// Shared ESLint (flat config) for the whole frontend workspace.
// Apps extend this via `eslint .` from the frontend root; there are no
// per-app overrides yet (Phase 3 scaffolds are deliberately minimal).
import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.astro/**',
      '**/*.gen.ts',
      'pnpm-lock.yaml',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  }
)
