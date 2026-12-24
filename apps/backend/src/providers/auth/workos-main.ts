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

const JWKS_MAX_AGE_MS = 10 * 60_000
const JWKS_RETRY_MS = 30_000
/** Plain data, unlike the providers above, so requests can share it on every platform. */
let jwksCache: { keys: HonoJsonWebKey[], fetchedAt: number } | undefined

/** WorkOS's signing keys, fetched again when they are old or do not include `kid`. */
export async function getWorkOSJwks(kid?: string): Promise<{ keys: HonoJsonWebKey[] }> {
  const cached = jwksCache
  const isKnown = !!cached?.keys.some(key => key.kid === kid)
  if (cached && isKnown && Date.now() - cached.fetchedAt < JWKS_MAX_AGE_MS)
    return cached

  try {
    const workos = await getWorkOS()
    const jwks = await workos.userManagement.getJWKS()
    if (!jwks)
      throw new Error('Cannot initialize JWKS client')

    await jwks.reload()
    jwksCache = {
      keys: jwks.jwks()!.keys as HonoJsonWebKey[],
      fetchedAt: Date.now(),
    }
    return jwksCache
  }
  catch (e) {
    // An old key still proves the token; only an unknown one needs the fetch.
    if (cached && isKnown) {
      // Not every request has to wait for WorkOS while it is down.
      cached.fetchedAt = Date.now() - JWKS_MAX_AGE_MS + JWKS_RETRY_MS
      return cached
    }
    throw e
  }
}
