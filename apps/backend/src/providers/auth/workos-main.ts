import type { WorkOSOptions } from '@workos-inc/node'
import type { HonoJsonWebKey } from 'hono/utils/jwt/jws'
import { DetailedError } from '@namesmt/utils'
import { WorkOS } from '@workos-inc/node'
import { env } from 'std-env'
import { cacheProvider, getCachedProvider } from '..'

function missingWorkOSEnvs() {
  return ['WORKOS_CLIENT_ID', 'WORKOS_API_KEY', 'WORKOS_REDIRECT_URI'].filter(key => !env[key])
}

/**
 * Reports a half-finished setup at startup, since requests only fail once someone signs in.
 * `WORKOS_REDIRECT_URI` alone does not count: the committed env files set it.
 */
export function reportPartialWorkOSConfig() {
  const missingEnvs = missingWorkOSEnvs()
  if (missingEnvs.length && (env.WORKOS_CLIENT_ID || env.WORKOS_API_KEY))
    console.error(`WorkOS is only partly configured, sign-in will not work. Missing env: ${missingEnvs.join(', ')}`)
}

export function getCachedWorkOS(): Awaited<ReturnType<typeof initWorkOS>> | undefined {
  return getCachedProvider('workos-main--workos')
}

/** Initialized on first use, so only the routes that need WorkOS fail when it is not configured. */
export async function getWorkOS() {
  return getCachedWorkOS() ?? await initWorkOS()
}

/**
 * For session refreshes, which a request waits on: one 3 s attempt instead of the SDK's retries,
 * which also sleep for as long as `Retry-After` asks.
 */
export async function getRefreshWorkOS(): Promise<WorkOS> {
  return getCachedProvider('workos-main--workos-refresh')
    ?? await initWorkOS('workos-main--workos-refresh', { timeout: 3000, maxRetries: 0 })
}

async function initWorkOS(cacheKey = 'workos-main--workos', options: WorkOSOptions = {}) {
  const missingEnvs = missingWorkOSEnvs()
  if (missingEnvs.length) {
    throw new DetailedError(`Authentication is not configured, missing env: ${missingEnvs.join(', ')}`, {
      statusCode: 503,
      code: 'AUTH_NOT_CONFIGURED',
    })
  }

  const workos = new WorkOS(env.WORKOS_API_KEY!, {
    clientId: env.WORKOS_CLIENT_ID!,
    ...options,
  })

  cacheProvider(cacheKey, workos)

  return workos
}

export async function getWorkOSJwks() {
  const workos = await getWorkOS()
  const jwks = await workos.userManagement.getJWKS()

  if (!jwks)
    throw new Error('Cannot initialize JWKS client')

  if (!jwks.jwks())
    await jwks.reload()

  return jwks.jwks()! as { keys: HonoJsonWebKey[] }
}
