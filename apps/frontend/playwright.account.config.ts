import process from 'node:process'
import { config as loadEnv } from 'dotenv'
import config from './playwright.config'

// Names the Convex deployment, which `e2e/account.prepare.ts` has made by now.
loadEnv({ path: '../backend-convex/.env.local', quiet: true })

/** What the test plays: an AI provider on this machine, which Convex has to be allowed to call. */
export const PROVIDER_PORT = 4199

/** Where that Convex runs. */
export const CONVEX_VERSION_URL = `${process.env.CONVEX_URL ?? 'http://127.0.0.1:3210'}/version`

const servers = config.webServer as Exclude<typeof config.webServer, unknown[] | undefined>[] | undefined

/**
 * Signs in for real, without any account: against WorkOS's emulator and a Convex deployment on this
 * machine. Uses the servers of `pnpm run dev:auth` if they run, and otherwise starts its own.
 * Run it with `pnpm run test:e2e:account`, which prepares that deployment first.
 */
export default {
  ...config,
  testIgnore: undefined,
  testMatch: 'account.spec.ts',
  webServer: servers && [
    {
      command: 'pnpm run dev:emulator',
      cwd: '../backend',
      url: `${process.env.WORKOS_API_URL}/health`,
      reuseExistingServer: true,
    },
    {
      command: 'pnpm run dev',
      cwd: '../backend-convex',
      url: CONVEX_VERSION_URL,
      reuseExistingServer: true,
      timeout: 180_000,
    },
    // The frontend then finds this Convex by itself.
    ...servers.map(({ env, ...server }) => server),
  ],
}
