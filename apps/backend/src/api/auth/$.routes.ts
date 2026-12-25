import { objectOmit, objectPick } from '@namesmt/utils'
import { type } from 'arktype'
import { describeRoute, resolver } from 'hono-openapi'
import { decode } from 'hono/jwt'
import { env } from 'std-env'
import { appFactory } from '#src/helpers/factory.js'
import { errorResponse } from '#src/helpers/openapi.js'
import { getWorkOS, isWorkOSConfigured } from '#src/providers/auth/workos-main.js'
import { checkAuth } from './$.middleware'

interface PendingSignIn {
  /**
   * Correlates the callback with the browser that started the flow. Without it, an attacker can
   * complete sign-in with their own account and hand the callback URL to a victim, silently signing
   * the victim into the attacker's account.
   */
  state: string
  path: string
}

/** Several, as people start sign-in again in another tab or after going back. */
const MAX_PENDING_SIGN_INS = 5
/** They share a cookie of at most 4 KB with the session. */
const MAX_PENDING_BYTES = 700

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

/** Adds a sign-in and forgets the oldest ones that no longer fit. */
function withSignIn(pending: PendingSignIn[] = [], { state, path }: PendingSignIn) {
  const signIn = { state, path }
  if (byteLength([signIn]) > MAX_PENDING_BYTES)
    signIn.path = '/'

  const kept = [...pending, signIn].slice(-MAX_PENDING_SIGN_INS)
  while (byteLength(kept) > MAX_PENDING_BYTES)
    kept.shift()
  return kept
}

/** Appended, not resolved, so that no path can leave the site. */
function siteUrl(path = '/') {
  return new URL(`${env.FRONTEND_URL!}${path.startsWith('/')
    ? ''
    : '/'}${path}`)
}

const notConfiguredResponse = errorResponse('WorkOS is not configured (`AUTH_NOT_CONFIGURED`).')

export const authRoutesApp = appFactory.createApp()
  .get(
    '/authState',
    checkAuth({
      throwOnBadToken: false,
      throwOnUnauthenticated: false,
    }),
    describeRoute({
      summary: 'Read the current auth state',
      description: `Returns the caller's auth state: the profile without its \`private\` block plus the access token, or \`userAuth: null, tokens: null\` when there is no session. \`configured\` is \`false\` when this deployment has no WorkOS keys, so sign-in cannot work. Public, no session needed: a missing, expired or revoked session token is reported as signed-out instead of an error. Answers 503 and keeps the session when WorkOS is unreachable and an expired token could not be refreshed or a token could not be checked. Reads the sealed \`backend-auth\` cookie, asks WorkOS only when the token is due for a refresh, and rewrites the cookie when the token changes or is dropped. The access token is handed to page JavaScript for Convex; the refresh token never leaves the cookie.`,
      responses: {
        200: {
          description: 'The current session, or nulls when signed out.',
          content: {
            // Nullable on purpose: signed-out is a 200, not a 401.
            'application/json': {
              schema: resolver(type({
                configured: 'boolean',
                userAuth: type({
                  'id': 'string',
                  'firstName': 'string',
                  'fullName': 'string',
                  'email': 'string',
                  'avatar?': 'string',
                }).or('null'),
                tokens: type({
                  accessToken: 'string',
                }).or('null'),
              })),
            },
          },
        },
      },
    }),
    async (c) => {
      const auth = c.get('backend-auth')

      const userAuth = auth.data.userAuth
      if (!userAuth) {
        return c.json({
          configured: isWorkOSConfigured(),
          userAuth: null,
          tokens: null,
        })
      }

      return c.json({
        configured: isWorkOSConfigured(),
        userAuth: objectOmit(userAuth, ['private']),
        tokens: objectPick(userAuth.private, ['accessToken']),
      })
    },
  )

  .get(
    '/login',
    describeRoute({
      summary: 'Start WorkOS sign-in and redirect',
      description: `Redirects to the WorkOS AuthKit sign-in page. Public, no session needed. Records the \`path\` query in the sealed \`backend-auth\` cookie so the callback knows where to return, then answers 302 to AuthKit. \`path\` is appended to \`FRONTEND_URL\` rather than resolved, so it cannot leave the frontend origin; one of more than about 600 bytes is replaced by \`/\`. The last ${MAX_PENDING_SIGN_INS} unfinished sign-ins of a browser are remembered, fewer when their paths are long.`,
      responses: {
        302: {
          description: 'Redirect to the AuthKit authorize URL.',
          headers: {
            'location': {
              description: 'WorkOS authorize URL for this client.',
              schema: { type: 'string' },
            },
            'set-cookie': {
              description: 'Sealed `backend-auth` cookie, which remembers this sign-in.',
              schema: { type: 'string' },
            },
          },
        },
        503: notConfiguredResponse,
      },
    }),
    async (c) => {
      const workos = getWorkOS()
      const auth = c.get('backend-auth')

      const state = crypto.randomUUID()

      const authorizationUrl = workos.userManagement.getAuthorizationUrl({
      // Specify that we'd like AuthKit to handle the authentication flow
        provider: 'authkit',
        clientId: workos.clientId!,
        redirectUri: env.WORKOS_REDIRECT_URI!,
        state,
      })

      auth.data.signIns = withSignIn(auth.data.signIns, { state, path: c.req.query('path') ?? '/' })

      // Redirect the user to the AuthKit sign-in page
      return c.redirect(authorizationUrl)
    },
  )

  .get(
    '/callback',
    describeRoute({
      summary: 'Finish sign-in and set the session',
      description: `Exchanges the AuthKit \`code\` for a WorkOS session, writes the profile plus its access and refresh tokens into the sealed \`backend-auth\` cookie, and redirects to the \`path\` saved by \`/login\` (default \`/\`, always on \`FRONTEND_URL\`). Public, no session needed, but \`state\` must match a value that \`/login\` stored in the caller's sealed cookie; it is removed on first use, so a callback URL cannot be replayed and login CSRF is refused. When sign-in cannot finish, it also answers 302 and leaves the session as it was: with \`signIn=failed\` added to the query of the \`path\`, or of \`/\` when \`state\` is unknown. That covers an unknown \`state\`, a missing \`code\`, a person who cancelled, and a code that WorkOS refuses or cannot check. Only a browser that already has a session and brings an unknown \`state\`, such as by loading the callback again, is sent to \`/\` without it.`,
      responses: {
        302: {
          description: 'Redirect back to the frontend, signed in unless the address has `signIn=failed`.',
          headers: {
            'location': {
              description: '`FRONTEND_URL` + the saved `path`, with `signIn=failed` in its query when sign-in did not finish.',
              schema: { type: 'string' },
            },
            'set-cookie': {
              description: 'Sealed `backend-auth` cookie holding the new session. Absent when nothing in it changed.',
              schema: { type: 'string' },
            },
          },
        },
        503: notConfiguredResponse,
      },
    }),
    async (c) => {
      const workos = getWorkOS()
      const auth = c.get('backend-auth')

      const state = c.req.query('state')
      const signIn = auth.data.signIns?.find(pending => pending.state === state)

      // The callback was loaded again.
      if (!signIn && auth.data.userAuth)
        return c.redirect(siteUrl().href)

      // Single-use whatever comes next, so a leaked callback URL cannot be replayed.
      if (signIn)
        auth.data.signIns = auth.data.signIns!.filter(pending => pending !== signIn)

      const backTo = siteUrl(signIn?.path)
      const code = c.req.query('code')
      const session = signIn && code
        ? await workos.userManagement.authenticateWithCode({
            clientId: workos.clientId!,
            code,
            session: { sealSession: false }, // We will manage the session ourselves via `hono-cookie-state`, no need to seal here.
          }).catch(e => console.error(e))
        : undefined
      if (!session) {
        // The site says so and offers to try again. Never start over from here: it could go round in circles.
        backTo.searchParams.set('signIn', 'failed')
        return c.redirect(backTo.href)
      }
      const { user, accessToken, refreshToken } = session

      auth.data.userAuth = {
        id: user.id,
        avatar: user.profilePictureUrl || undefined,
        email: user.email,
        firstName: user.firstName || 'N/A',
        fullName: `${user.firstName || 'N/A'} ${user.lastName || 'N/A'}`,

        private: {
          accessToken,
          refreshToken,
          sessionId: decode(accessToken).payload.sid as string,
        },
      }

      return c.redirect(backTo.href)
    },
  )

  .get(
    '/logout',
    describeRoute({
      summary: 'End the session and sign out',
      description: `Drops the \`backend-auth\` cookie and redirects to the WorkOS logout URL for the stored session, which revokes it. Anyone may call it; without a session it just answers 302 to \`/\` on the API origin. State-changing GET, so a cross-site top-level navigation can force a sign-out.`,
      responses: {
        302: {
          description: 'Redirect to the WorkOS logout URL, or to `/` when already signed out.',
          headers: {
            'location': {
              description: 'WorkOS logout URL, or `/`.',
              schema: { type: 'string' },
            },
            'set-cookie': {
              description: 'Sealed `backend-auth` cookie with the session cleared.',
              schema: { type: 'string' },
            },
          },
        },
        503: notConfiguredResponse,
      },
    }),
    async (c) => {
      const workos = getWorkOS()
      const auth = c.get('backend-auth')
      if (!auth.data.userAuth)
        return c.redirect('/')

      const url = workos.userManagement.getLogoutUrl({
        sessionId: auth.data.userAuth.private.sessionId,
      })

      auth.data = {}

      return c.redirect(url)
    },
  )
