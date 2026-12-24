import type { WorkOSOptions } from '@workos-inc/node'
import type { HonoJsonWebKey } from 'hono/utils/jwt/jws'
import { DetailedError } from '@namesmt/utils'
import { WorkOS } from '@workos-inc/node'
import { env } from 'std-env'
import { lazy } from '#src/helpers/lazy.js'

function missingWorkOSEnvs() {
  return [
    'WORKOS_CLIENT_ID',
    'WORKOS_API_KEY',
    'WORKOS_REDIRECT_URI',
    'FRONTEND_URL',
  ].filter(key => !env[key])
}

/**
 * Reports a half-finished setup at startup, since requests only fail once someone signs in.
 * The two addresses alone do not count: the committed env files set them.
 */
export function reportPartialWorkOSConfig() {
  const missingEnvs = missingWorkOSEnvs()
  if (missingEnvs.length && (env.WORKOS_CLIENT_ID || env.WORKOS_API_KEY))
    console.error(`WorkOS is only partly configured, sign-in will not work. Missing env: ${missingEnvs.join(', ')}`)
}

/** Whether sign-in can work, so that a frontend can say so instead of offering it. */
export function isWorkOSConfigured() {
  return missingWorkOSEnvs().length === 0
}

/** Created on first use, so only the routes that need WorkOS fail when it is not configured. */
export const getWorkOS = lazy(() => createWorkOS())

/**
 * For session refreshes, which a request waits on: one 3 s attempt instead of the SDK's retries,
 * which also sleep for as long as `Retry-After` asks.
 */
export const getRefreshWorkOS = lazy(() => createWorkOS({ timeout: 3000, maxRetries: 0 }))

function createWorkOS(options: WorkOSOptions = {}) {
  const missingEnvs = missingWorkOSEnvs()
  if (missingEnvs.length) {
    throw new DetailedError(`Authentication is not configured, missing env: ${missingEnvs.join(', ')}`, {
      statusCode: 503,
      code: 'AUTH_NOT_CONFIGURED',
    })
  }

  return new WorkOS(env.WORKOS_API_KEY!, {
    clientId: env.WORKOS_CLIENT_ID!,
    ...options,
  })
}

const JWKS_MAX_AGE_MS = 10 * 60_000
const JWKS_RETRY_MS = 30_000
let jwksCache: { keys: HonoJsonWebKey[], fetchedAt: number } | undefined

/** WorkOS's signing keys, fetched again when they are old or do not include `kid`. */
export async function getWorkOSJwks(kid?: string): Promise<{ keys: HonoJsonWebKey[] }> {
  const cached = jwksCache
  const isKnown = !!cached?.keys.some(key => key.kid === kid)
  if (cached && isKnown && Date.now() - cached.fetchedAt < JWKS_MAX_AGE_MS)
    return cached

  try {
    // Not the SDK's own key set: requests would share its pending fetch, which Workers do not allow.
    const workos = getWorkOS()
    const res = await fetch(workos.userManagement.getJwksUrl(workos.clientId!), {
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok)
      throw new Error(`WorkOS answered ${res.status} for its signing keys`)

    const { keys } = await res.json() as { keys: HonoJsonWebKey[] }
    jwksCache = {
      keys,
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
