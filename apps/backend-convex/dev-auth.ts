import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import process from 'node:process'
import { parseEnvFile } from '@local/common/src/utils/env'
import { resolve } from 'pathe'

/**
 * For `pnpm run dev:auth`: makes the Convex deployment on this machine accept who signs in with
 * WorkOS's emulator, and creates that deployment first if there is none.
 */
const { WORKOS_API_URL, WORKOS_CLIENT_ID } = process.env
const settings: Record<string, string | undefined> = {
  ...process.env,
  ...await parseEnvFile(resolve(import.meta.dirname, '.env.local')).catch(() => ({})),
}

// Anyone can sign in as anyone with the emulator, so nothing that others can reach may trust it.
if (
  settings.CONVEX_DEPLOY_KEY
  || settings.CONVEX_SELF_HOSTED_URL
  || (settings.CONVEX_DEPLOYMENT && !/^(?:anonymous|local):/.test(settings.CONVEX_DEPLOYMENT))
) {
  console.error('dev:auth needs a Convex deployment on this machine, but another one is set up. Move apps/backend-convex/.env.local away (and unset CONVEX_* variables) while you use it.')
  process.exit(1)
}

function convex(args: string[], input?: string) {
  return execFileSync('convex', args, {
    cwd: import.meta.dirname,
    // Without an account
    env: { ...process.env, CONVEX_AGENT_MODE: 'anonymous' },
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'inherit'],
    shell: process.platform === 'win32',
  })
}

convex(['init'])
convex(['env', 'set', '--force'], `
CUSTOM_JWT_ISSUER=${WORKOS_API_URL}/user_management/${WORKOS_CLIENT_ID}
CUSTOM_JWT_JWKS_URL=${WORKOS_API_URL}/sso/jwks/${WORKOS_CLIENT_ID}
CUSTOM_JWT_CLIENT_ID=${WORKOS_CLIENT_ID}
`)
// Chat keeps API keys with it.
if (!/^CHAT_KEY_SECRET$/m.test(convex(['env', 'list', '--names-only'])))
  convex(['env', 'set', 'CHAT_KEY_SECRET'], randomBytes(32).toString('base64'))
convex(['dev', '--once'])
