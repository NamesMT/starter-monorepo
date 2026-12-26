import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

/**
 * Unit tests for the app's plain TypeScript and components.
 *
 * There is no Nuxt instance: tests stub the few auto-imports they need. Anything that needs more is
 * covered by Playwright in `e2e/`.
 */
export default defineConfig({
  plugins: [
    vue(),
  ],
  resolve: {
    alias: {
      '#layers/nuxt-layer-common': fileURLToPath(new URL('../../locals/nuxt-layer-common', import.meta.url)),
    },
  },
  test: {
    environment: 'happy-dom',
    // Turbo keeps every core busy, so that a test which loads many components can take seconds.
    testTimeout: 30_000,
    include: ['app/**/*.test.ts', 'test/**/*.test.ts'],
    // Playwright owns `e2e/` and drives a real browser; vitest must not collect it.
    exclude: ['e2e/**', 'node_modules/**', '.nuxt/**'],
  },
})
