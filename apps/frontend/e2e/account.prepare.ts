import { execSync } from 'node:child_process'
import process from 'node:process'
import { CONVEX_VERSION_URL, PROVIDER_PORT } from '../playwright.account.config'

/**
 * Prepares Convex for the account test, before Playwright starts it as a server: each command here
 * starts and stops Convex by itself, so Playwright would take it as ready too early.
 */
const isRunning = await fetch(CONVEX_VERSION_URL).then(({ ok }) => ok, () => false)

if (!process.env.E2E_BASE_URL && !isRunning) {
  const inConvex = (command: string, input?: string) => execSync(command, {
    cwd: '../backend-convex',
    input,
    stdio: [
      input ? 'pipe' : 'ignore',
      'inherit',
      'inherit',
    ],
  })
  inConvex('pnpm run dev:prepareAuth')
  inConvex('pnpm exec convex env set', `CHAT_PRIVATE_PROVIDER_ORIGINS=http://127.0.0.1:${PROVIDER_PORT}\n`)
}
