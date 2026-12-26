import type { UserAuthState } from '@local/common/src/types/user'
import type { AuthenticationResponse } from '@workos-inc/node'
import type { Context, MiddlewareHandler } from 'hono'
import type { HonoEnv } from '#src/types.js'
import { tokenRefreshAt } from '@local/common/src/utils/authToken'
import { DetailedError } from '@namesmt/utils'
import { describeRoute } from 'hono-openapi'
import { decode, verifyWithJwks } from 'hono/jwt'
import { env } from 'std-env'
import { appFactory } from '#src/helpers/factory.js'
import { logError } from '#src/helpers/log.js'
import { BACKEND_AUTH_SCHEME, errorResponse } from '#src/helpers/openapi.js'
import { getRefreshWorkOS, getWorkOSJwks } from '#src/providers/auth/workos-main.js'

/**
 * Documents the middleware itself as requiring the session cookie and able to answer 401, so every
 * guarded route is covered without per-route boilerplate. hono-openapi merges specs in registration
 * order, so a guard registered before the route's own `describeRoute` keeps its `security`.
 */
function documentedAuth<T extends MiddlewareHandler<any, any, any>>(middleware: T, security: Record<string, string[]>[]) {
  return Object.assign(
    middleware,
    describeRoute({
      security,
      responses: {
        401: errorResponse('No session, or its token is expired/revoked.'),
        503: errorResponse('The session could not be checked or refreshed right now (`AUTH_REFRESH_UNAVAILABLE`, `AUTH_NOT_CONFIGURED`). It is kept; retry later.'),
      },
    }),
  )
}

/** WorkOS is asked again this long after a failed refresh; sooner once the session is unusable. */
const REFRESH_PAUSE_MS = 30_000
const EXPIRED_REFRESH_PAUSE_MS = 5_000
/** Last failed refresh per session id. Process-local: it only spares requests a pointless wait. */
const refreshFailedAt = new Map<string, number>()

/**
 * Whether a failed refresh says nothing about the session. WorkOS documents network errors, 408,
 * 429 and 5xx as transient and everything else as terminal; 401 and a missing configuration are
 * added because they are about this deployment's own key.
 *
 * @see https://workos.com/docs/authkit/session-resilience
 */
function isTransientRefreshError(e: any) {
  const status = e?.status ?? e?.statusCode
  return typeof status !== 'number' || status >= 500 || [401, 408, 429].includes(status)
}

/** One short attempt, plus one more when another request is refreshing the same session (429). */
async function requestRefresh(refreshToken: string) {
  const workos = getRefreshWorkOS()
  const attempt = () => workos.userManagement.authenticateWithRefreshToken({ clientId: workos.clientId!, refreshToken })

  return await attempt().catch(async (e) => {
    if (e?.status !== 429)
      throw e
    await new Promise(resolve => setTimeout(resolve, 500))
    return await attempt()
  })
}

/** What the session keeps of WorkOS's answer. Only these fields: the cookie holds at most 4 KB. */
export function toUserAuth({ user, accessToken, refreshToken }: AuthenticationResponse, sessionId: string): UserAuthState {
  return {
    id: user.id,
    avatar: user.profilePictureUrl || undefined,
    email: user.email,
    firstName: user.firstName || 'N/A',
    fullName: `${user.firstName || 'N/A'} ${user.lastName || 'N/A'}`,

    private: { accessToken, refreshToken, sessionId },
  }
}

/**
 * Refreshes the session's token and profile when it is due, ending the session only when WorkOS refuses it.
 *
 * Runs from `checkAuth`, not on every route, so public routes never wait on WorkOS.
 */
async function refreshSession(c: Context<HonoEnv>, userAuth: UserAuthState) {
  const auth = c.get('backend-auth')
  // A token we cannot decode is a session we cannot use.
  const times = tokenTimes(userAuth.private.accessToken)
  if (times === undefined) {
    auth.data.userAuth = undefined
    return
  }

  const now = Date.now()
  if (now < tokenRefreshAt(times))
    return

  const { sessionId } = userAuth.private
  const isExpired = () => times.exp * 1000 <= Date.now()
  const failedAt = refreshFailedAt.get(sessionId)
  const isPaused = failedAt !== undefined && now < failedAt + (isExpired()
    ? EXPIRED_REFRESH_PAUSE_MS
    : REFRESH_PAUSE_MS)

  if (!isPaused) {
    try {
      const answer = await requestRefresh(userAuth.private.refreshToken)
      refreshFailedAt.delete(sessionId)

      const newSessionId = tokenSessionId(answer.accessToken)
      if (!newSessionId)
        logError(c, 'refreshed token carries no session id')

      auth.data.userAuth = newSessionId
        ? toUserAuth(answer, newSessionId)
        : undefined
      return
    }
    catch (e) {
      logError(c, e)

      if (!isTransientRefreshError(e)) {
        auth.data.userAuth = undefined
        return
      }

      for (const [id, at] of refreshFailedAt) {
        if (at + REFRESH_PAUSE_MS <= now)
          refreshFailedAt.delete(id)
      }
      refreshFailedAt.set(sessionId, Date.now())
    }
  }

  // Not signed out, but not provably signed in either: keep the cookie and say so.
  // Checked again: the token may have expired while the attempt timed out.
  if (isExpired())
    throw authUnavailable()
}

function authUnavailable() {
  return new DetailedError('The session could not be checked or refreshed, try again later', {
    statusCode: 503,
    code: 'AUTH_REFRESH_UNAVAILABLE',
  })
}

/** The token's `exp` and `iat`, or `undefined` when it carries no usable expiry. */
function tokenTimes(token: string): { exp: number, iat?: number } | undefined {
  try {
    const { exp, iat } = decode(token).payload
    return typeof exp === 'number'
      ? {
          exp,
          iat: typeof iat === 'number'
            ? iat
            : undefined,
        }
      : undefined
  }
  catch {
    return undefined
  }
}

/** The token's `sid`, or `undefined` when it cannot be decoded. */
function tokenSessionId(token: string): string | undefined {
  try {
    return decode(token).payload.sid as string | undefined
  }
  catch {
    return undefined
  }
}

/** The id of the key that signed the token, or `undefined` when it cannot be decoded. */
function tokenKeyId(token: string): string | undefined {
  try {
    return decode(token).header.kid
  }
  catch {
    return undefined
  }
}

export type checkAuthParams = {
  /**
   * Throws when the user is simply not authenticated yet (expired/revoked is still valid).
   *
   * @default true
   */
  throwOnUnauthenticated?: boolean

  /**
   * Throws when user is authenticated but the token fails to verify (including revoked, etc).
   * While WorkOS is unreachable, a token that is expired or cannot be checked always answers 503 and keeps the session.
   *
   * @default true
   */
  throwOnBadToken?: boolean
}
export function checkAuth({ throwOnUnauthenticated = true, throwOnBadToken = true }: checkAuthParams = {}) {
  const middleware = appFactory.createMiddleware(async (c, next) => {
    const auth = c.get('backend-auth')
    if (auth.data.userAuth)
      await refreshSession(c, auth.data.userAuth)

    const userAuth = auth.data.userAuth
    if (!userAuth) {
      if (throwOnUnauthenticated)
        throw new DetailedError('user is not authenticated', { statusCode: 401 })

      return await next()
    }

    const { keys } = await getWorkOSJwks(tokenKeyId(userAuth.private.accessToken))
      .catch((e) => {
        if (e?.code === 'AUTH_NOT_CONFIGURED')
          throw e

        // Without the keys, the token is neither good nor bad.
        logError(c, e)
        throw authUnavailable()
      })

    const payload = await verifyWithJwks(userAuth.private.accessToken, {
      keys,
      allowedAlgorithms: ['RS256'],
      // WorkOS's clock may be slightly ahead, and a new token is used at once.
      verification: { iat: false },
    })
      .catch((e) => {
        // Expired since `refreshSession` looked, e.g. while the JWKS loaded: due, not bad.
        if (e?.name === 'JwtTokenExpired')
          throw authUnavailable()

        // Clears `userAuth` if token is bad
        // Not the error itself: its message holds the token.
        logError(c, `session ended: its token failed to verify (${e?.name})`)
        auth.data.userAuth = undefined

        if (throwOnBadToken)
          throw e
      })

    if (!payload)
      return await next()

    // The cookie is the session; the token is the proof. Nothing above ties them together:
    // a cookie naming any user would otherwise be accepted as long as it carried *some*
    // validly signed token. Bind the two on the subject, the session, and the WorkOS
    // environment that issued the token.
    const mismatch = sessionTokenMismatch(payload, userAuth)
    if (mismatch) {
      logError(c, `session ended: ${mismatch}`)
      auth.data.userAuth = undefined

      if (throwOnBadToken)
        throw new DetailedError(mismatch, { statusCode: 401 })
    }

    // TODO: permission tokens system here

    await next()
  })

  // Optional auth: the session may be absent, so the requirement is "cookie or no cookie".
  // With `throwOnUnauthenticated: false` a bad token also only clears the session, hence no 401.
  const security: Record<string, string[]>[] = throwOnUnauthenticated
    ? [
        { [BACKEND_AUTH_SCHEME]: [] },
      ]
    : [
        { [BACKEND_AUTH_SCHEME]: [] },
        {},
      ]

  return documentedAuth(middleware, security)
}

/**
 * Why a verified token does not belong to the session that presented it, or `undefined` when it
 * does. A signature check alone says nothing about which user the cookie claims to be, and every
 * WorkOS environment's tokens are signed by WorkOS, so the client has to be bound too.
 */
export function sessionTokenMismatch(
  payload: Record<string, any>,
  userAuth: UserAuthState,
) {
  if (payload.sub !== userAuth.id)
    return 'session user does not match token subject'

  // Stored from the same token at sign-in; a different value means the session was swapped.
  if (payload.sid && payload.sid !== userAuth.private.sessionId)
    return 'session does not match token session'

  // The issuer names the client only in some WorkOS environments, and not always the application's:
  // https://workos.com/docs/reference/authkit/session-tokens/access-token
  const clientId = env.WORKOS_CLIENT_ID
  if (clientId) {
    const tokenClientId = payload.client_id ?? payload.azp
    if (typeof tokenClientId === 'string') {
      if (tokenClientId !== clientId)
        return 'token was issued for a different WorkOS client'
    }
    else if (typeof payload.iss === 'string' && /\/client_\w+/.test(payload.iss) && !payload.iss.endsWith(`/${clientId}`)) {
      return 'token issuer is not this WorkOS client'
    }
  }

  return undefined
}
