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

/** Each of these can make Convex's CLI use a deployment elsewhere, whatever `CONVEX_DEPLOYMENT` says. */
const ELSEWHERE = [
  'CONVEX_DEPLOY_KEY',
  'CONVEX_DEPLOYMENT_TOKEN',
  'CONVEX_DEPLOY_CONFIG',
  'CONVEX_SELF_HOSTED_URL',
  'CONVEX_SELF_HOSTED_ADMIN_KEY',
]

/** As Convex's CLI reads it: `anonymous-` is part of the name, and only `local` counts as a type of its own. */
function isOnThisMachine(deployment: string) {
  const parts = deployment.split(':')
  return parts[0] === 'local' || parts.at(-1)!.startsWith('anonymous-')
}

/**
 * The deployment that Convex's CLI would use, or nothing if it would create one on this machine.
 * Anyone can sign in as anyone with the emulator, so nothing that others can reach may trust it.
 */
async function getDeployment() {
  const readEnv = (file: string) => parseEnvFile(resolve(import.meta.dirname, file)).catch(() => ({}))
  // In the CLI's order
  const files: Record<string, string | undefined> = {
    ...await readEnv('.env'),
    ...await readEnv('.env.local'),
  }
  const settings = {
    ...files,
    ...process.env,
  }

  // Also the files alone: Turborepo starts `convex dev` later without the shell's variables.
  for (const { CONVEX_DEPLOYMENT, CONVEX_ALLOW_ANONYMOUS, ...others } of [settings, files]) {
    if (
      ELSEWHERE.some(name => others[name])
      || CONVEX_ALLOW_ANONYMOUS === 'false'
      || (CONVEX_DEPLOYMENT && !isOnThisMachine(CONVEX_DEPLOYMENT))
    ) {
      console.error('dev:auth needs a Convex deployment on this machine, but another one is set up. Move apps/backend-convex/.env.local away (and unset CONVEX_* variables, also in .env there) while you use it.')
      process.exit(1)
    }
  }
  // An empty variable hides the one that `convex init` writes.
  return settings.CONVEX_DEPLOYMENT || files.CONVEX_DEPLOYMENT
}

async function convex(args: string[], input?: string) {
  // Again each time, as `convex init` writes the file.
  const deployment = await getDeployment()
  return execFileSync('convex', args, {
    cwd: import.meta.dirname,
    env: {
      ...process.env,
      // Empty rather than missing, or the CLI would take them from its files.
      ...Object.fromEntries(ELSEWHERE.map(name => [name, ''])),
      CONVEX_DEPLOYMENT: deployment ?? '',
      // Without an account
      CONVEX_AGENT_MODE: 'anonymous',
    },
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'inherit'],
    shell: process.platform === 'win32',
  })
}

await convex(['init'])
await convex(['env', 'set', '--force'], `
CUSTOM_JWT_ISSUER=${WORKOS_API_URL}/user_management/${WORKOS_CLIENT_ID}
CUSTOM_JWT_JWKS_URL=${WORKOS_API_URL}/sso/jwks/${WORKOS_CLIENT_ID}
CUSTOM_JWT_CLIENT_ID=${WORKOS_CLIENT_ID}
`)
// Chat keeps API keys with it.
if (!/^CHAT_KEY_SECRET$/m.test(await convex(['env', 'list', '--names-only'])))
  await convex(['env', 'set', 'CHAT_KEY_SECRET'], randomBytes(32).toString('base64'))
await convex(['dev', '--once'])
