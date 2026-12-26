import { fileURLToPath } from 'node:url'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

/**
 * Unit tests for the app's plain TypeScript, and for how a message renders.
 *
 * There is no Nuxt instance: `test/nuxt-imports.ts` stands in for the few auto-imports the message
 * components use. Anything that needs more is covered by Playwright in `e2e/`.
 */
export default defineConfig({
  plugins: [
    vue(),
  ],
  resolve: {
    alias: {
      '#imports': fileURLToPath(new URL('test/nuxt-imports.ts', import.meta.url)),
      '#layers/nuxt-layer-chat': fileURLToPath(new URL('.', import.meta.url)),
      '#layers/nuxt-layer-common': fileURLToPath(new URL('../nuxt-layer-common', import.meta.url)),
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
