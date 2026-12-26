import process from 'node:process'
import { config as loadEnv } from 'dotenv'
import config from './playwright.config'

// Names the Convex deployment, once there is one.
loadEnv({ path: '../backend-convex/.env.local', quiet: true })

/** What the test plays: an AI provider on this machine, which Convex has to be allowed to call. */
export const PROVIDER_PORT = 4199

const servers = config.webServer as Exclude<typeof config.webServer, unknown[] | undefined>[] | undefined

/**
 * Signs in for real, without any account: against WorkOS's emulator and a Convex deployment on this
 * machine. Uses the servers of `pnpm run dev:auth` if they run, and otherwise starts its own.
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
      command: `pnpm run dev:prepareAuth && echo CHAT_PRIVATE_PROVIDER_ORIGINS=http://127.0.0.1:${PROVIDER_PORT}| pnpm exec convex env set && pnpm run dev`,
      cwd: '../backend-convex',
      url: `${process.env.CONVEX_URL ?? 'http://127.0.0.1:3210'}/version`,
      reuseExistingServer: true,
      timeout: 180_000,
    },
    // The frontend then finds this Convex by itself.
    ...servers.map(({ env, ...server }) => server),
  ],
}
