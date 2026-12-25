import { precompile } from '@ark/aot/unplugin'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // As in the build, so the tests cover the Types that ship.
  plugins: [
    precompile.vite(),
  ],
  test: {
    // Some tests load the whole app, which takes seconds while Turbo keeps every core busy.
    testTimeout: 30_000,
    // What the app needs to answer under /api, so that a test can simply import it.
    env: {
      FRONTEND_URL: 'https://127.0.0.1:3300',
      COOKIE_STATE_SECRET: 'state-secret-for-the-tests-only-1',
      AUTH_COOKIE_SECRET: 'auth-secret-for-the-tests-only-22',
    },
  },
})
