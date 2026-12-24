import antfu from '@antfu/eslint-config'
import { configs as arktypeAot } from '@ark/aot/eslint'
import frontendNuxtConfig from './apps/frontend/.nuxt/eslint.config.mjs'

export default frontendNuxtConfig(await antfu(
  {
    typescript: true,
    vue: true,
    unocss: true,
    ignores: [
      '.sst',
      // `convex dev` writes these.
      '**/.convex/**',
      '**/convex/_generated/**',
      '**/convex/tsconfig.json',
      // `db:generate` writes these.
      'apps/backend/migrations/**/meta/**',
      '**/lib/shadcn/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  {
    files: ['apps/backend/**'],
    rules: {
      // Disable automatically transform `type` to `interface`, because Hono require the Bindings to be type.
      'ts/consistent-type-definitions': 'off',
    },
  },
  {
    // Reports a Type the backend's build cannot precompile.
    ...arktypeAot.recommended,
    files: ['apps/backend/src/**/*.ts'],
  },
  {
    // Convex reads env with `process.env`, and `chat/**` and `utils/**` run in the same runtime as `convex/**`.
    files: ['apps/backend-convex/{convex,chat,utils}/**'],
    rules: {
      'node/prefer-global/process': 'off',
    },
  },
  {
    rules: {
      // Relaxes inline statements a bit
      'style/max-statements-per-line': [
        'error',
        { max: 2 },
      ],
      // Allow top-level await
      'antfu/no-top-level-await': 'off',
      // Allow banning ts comments with warn
      'ts/ban-ts-comment': 'warn',
    },
  },
  // Allow trailing space for markdown formatting
  {
    files: ['**/*.md'],
    rules: {
      // // Experimental: allow multiple empty lines, this reduce conflicts AI Agents docs edits.
      // 'style/no-multiple-empty-lines': 'off',
      'style/no-trailing-spaces': 'off',
    },
  },
))
