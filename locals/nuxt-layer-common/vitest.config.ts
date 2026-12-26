import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

/** There is no Nuxt instance: tests stub the auto-imports, and `isClient` or `isServer` where it matters. */
export default defineConfig({
  plugins: [
    vue(),
    {
      name: 'nuxt-flags',
      transform: code => code
        .replaceAll('import.meta.client', 'globalThis.isClient')
        .replaceAll('import.meta.server', 'globalThis.isServer'),
    },
  ],
  test: {
    // Turbo keeps every core busy, so that a test which loads many components can take seconds.
    testTimeout: 30_000,
  },
})
