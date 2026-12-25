import type { app as App } from '#src/app.js'
import type { HonoEnv } from '#src/types.js'
import { Buffer } from 'node:buffer'
import { hc } from 'hono/client'
import { vi } from 'vitest'

const { privateKey, publicKey } = await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)
const jwk = {
  ...await crypto.subtle.exportKey('jwk', publicKey),
  kid: 'k1',
  alg: 'RS256',
  use: 'sig',
}

async function accessToken(userId: string, claims: Record<string, unknown>) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const iat = Math.floor(Date.now() / 1000)
  const body = `${encode({ alg: 'RS256', typ: 'JWT', kid: 'k1' })}.${encode({
    sub: userId,
    sid: 'session',
    iat,
    exp: iat + 3600,
    ...claims,
  })}`
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, Buffer.from(body))
  return `${body}.${Buffer.from(signature).toString('base64url')}`
}

/** For tests that send more requests than the samples allow a person. */
export const NO_RATE_LIMIT = {
  RATE_LIMITER: {
    limit: async () => ({ success: true }),
  },
}

/** What WorkOS puts into a token besides the user and the session. */
const WORKOS_CLAIMS = {
  iss: 'https://api.workos.com/user_management/client_test',
  client_id: 'client_test',
}

/**
 * The real app, freshly started with these variables. Only WorkOS is played here, and by
 * `answer` every other server, which are the real ones when it is left out.
 */
export async function startApp(vars: Record<string, string | undefined>, answer: typeof fetch = fetch, claims: Record<string, unknown> = WORKOS_CLAIMS) {
  vi.resetModules()
  for (const [name, value] of Object.entries({
    FRONTEND_URL: 'https://127.0.0.1:3300',
    COOKIE_STATE_SECRET: 'a'.repeat(32),
    AUTH_COOKIE_SECRET: 'b'.repeat(32),
    WORKOS_CLIENT_ID: 'client_test',
    WORKOS_API_KEY: 'sk_test',
    WORKOS_REDIRECT_URI: 'https://127.0.0.1:3300/api/auth/callback',
    ...vars,
  }))
    vi.stubEnv(name, value)

  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request
      ? input.url
      : input)
    if (url.hostname !== 'api.workos.com')
      return await answer(input, init)
    if (url.pathname.includes('/jwks/')) {
      return Response.json({
        keys: [
          jwk,
        ],
      })
    }
    // The sign-in code is the user's id.
    const { code } = JSON.parse(String(init?.body)) as { code: string }
    return Response.json({
      user: { object: 'user', id: code, email: `${code}@example.com` },
      access_token: await accessToken(code, claims),
      refresh_token: 'refresh',
    })
  })

  const { app } = await import('#src/app.js')

  return {
    app,
    /** The typed client that the frontends use, signed in as this user. */
    async signIn(userId: string, bindings: Partial<HonoEnv['Bindings']> = {}) {
      const cookieOf = (res: Response) => res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')
      const login = await app.request('/api/auth/login')
      const state = new URL(login.headers.get('location')!).searchParams.get('state')
      const callback = await app.request(`/api/auth/callback?code=${userId}&state=${state}`, {
        headers: {
          cookie: cookieOf(login),
        },
      })
      return hc<typeof App>('http://localhost', {
        headers: {
          cookie: cookieOf(callback),
        },
        fetch: (input: string | URL | Request, init?: RequestInit) => app.request(input as string, init, bindings),
      }).api.dummy
    },
  }
}
