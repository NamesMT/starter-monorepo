import process from 'node:process'
import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end tests against the real frontend and backend.
 *
 * Starts the dev servers that are not running yet, or tests the site at `E2E_BASE_URL`.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'https://127.0.0.1:3300'

const devServer = {
  command: 'dotenvx run -f ../../locals/common/dev/tls.env -f ../../.env -- pnpm run dev',
  reuseExistingServer: true,
  timeout: 180_000,
  ignoreHTTPSErrors: true,
}

export default defineConfig({
  testDir: './e2e',
  // Needs other servers, see `playwright.account.config.ts`.
  testIgnore: 'account.spec.ts',
  fullyParallel: true,
  // The longest tests need more than the default 30 s on CI's machines.
  timeout: 60_000,
  // A page takes seconds to load from the dev server on a busy machine.
  expect: { timeout: 20_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI
    ? [
        ['github'],
        [
          'html',
          { open: 'never' },
        ],
      ]
    : 'list',
  use: {
    baseURL,
    // Self-signed localcert; the API and dev proxy share it.
    ignoreHTTPSErrors: true,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  // The commands carry `NODE_TLS_REJECT_UNAUTHORIZED`, like the root `dev` scripts: without it the dev
  // proxy fails its own outbound call, and every `/api` request would answer 500.
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : [
        {
          ...devServer,
          url: baseURL,
          // Without an address, what needs Convex is not shown.
          env: { NUXT_PUBLIC_CONVEX_URL: process.env.NUXT_PUBLIC_CONVEX_URL ?? 'https://example-animal-123.convex.cloud' },
        },
        {
          ...devServer,
          cwd: '../backend',
          url: 'https://127.0.0.1:3400/api',
        },
      ],
})
