import type { UserAuthState } from '@local/common/src/types/user'
import type { HonoEnv } from '#src/types.js'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

process.env.WORKOS_CLIENT_ID = 'client_test'
process.env.WORKOS_API_KEY = 'sk_test'
process.env.WORKOS_REDIRECT_URI = 'https://127.0.0.1:3300/api/auth/callback'

const MINUTE = 60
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

/** A signed token issued `age` seconds ago that lives for `lifetime` seconds. */
async function token({ age, lifetime, kid = 'k1' }: { age: number, lifetime: number, kid?: string }) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const iat = Math.floor(Date.now() / 1000) - age
  const body = `${encode({ alg: 'RS256', typ: 'JWT', kid })}.${encode({
    sub: 'user_1',
    sid: 'session_1',
    iat,
    exp: iat + lifetime,
  })}`
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, Buffer.from(body))
  return `${body}.${Buffer.from(signature).toString('base64url')}`
}

/** Answers for WorkOS's refresh endpoint; the real SDK runs, so its error mapping is covered too. */
let refresh: (signal?: AbortSignal | null) => Response | Promise<Response>
let refreshCalls = 0
/** What WorkOS's key endpoint lists. */
let jwksKid = 'k1'
let jwksDown = false
let jwksCalls = 0
/** Every delay asked for, since the stub below runs timers at once. */
let refreshDelays: number[] = []

beforeEach(() => {
  vi.resetModules()
  refreshCalls = 0
  jwksKid = 'k1'
  jwksDown = false
  jwksCalls = 0
  refreshDelays = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  // The SDK backs off between its own retries.
  const realSetTimeout = globalThis.setTimeout
  vi.stubGlobal('setTimeout', (fn: () => void, ms = 0) => {
    refreshDelays.push(ms)
    return realSetTimeout(fn, 0)
  })
  vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request
      ? input.url
      : input)
    if (url.includes('/jwks/')) {
      jwksCalls++
      if (jwksDown)
        throw new TypeError('fetch failed')
      return Response.json({
        keys: [
          { ...jwk, kid: jwksKid },
        ],
      })
    }
    refreshCalls++
    return await refresh(init?.signal)
  }))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function setup(accessToken: string) {
  const { checkAuth } = await import('#src/api/auth/$.middleware.js')
  const { authRoutesApp } = await import('#src/api/auth/$.routes.js')
  const { errorHandler } = await import('#src/helpers/error.js')

  const userAuth: UserAuthState = {
    id: 'user_1',
    firstName: 'A',
    fullName: 'A A',
    email: 'a@example.com',
    private: { accessToken, refreshToken: 'refresh_1', sessionId: 'session_1' },
  }
  const session = {
    data: { userAuth } as { userAuth?: UserAuthState },
  }
  const app = new Hono<HonoEnv>()
    .onError(errorHandler)
    .use(async (c, next) => {
      c.set('backend-auth', session as any)
      await next()
    })
    .get('/public', c => c.text('OK'))
    .get('/guarded', checkAuth(), c => c.text('OK'))
    .route('/', authRoutesApp)

  return { app, session }
}

const transientFailures = {
  'network error': () => { throw new TypeError('fetch failed') },
  '429': () => Response.json({ message: 'slow down' }, { status: 429 }),
  '503': () => Response.json({ message: 'down' }, { status: 503 }),
}
const invalidGrant = () => Response.json({ error: 'invalid_grant', error_description: 'Session has already ended.' }, { status: 400 })

describe('session refresh', () => {
  it.each(Object.entries(transientFailures))('keeps a session whose token is still valid on %s', async (_name, fail) => {
    refresh = fail
    const { app, session } = await setup(await token({ age: 4.5 * MINUTE, lifetime: 5 * MINUTE }))

    const res = await app.request('/authState')

    expect(refreshCalls).toBeGreaterThan(0)
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toMatchObject({
      userAuth: { id: 'user_1' },
    })
    expect(session.data.userAuth).toBeDefined()
  })

  it('does not make every request wait on WorkOS while it is failing', async () => {
    refresh = transientFailures['503']
    const { app } = await setup(await token({ age: 4.5 * MINUTE, lifetime: 5 * MINUTE }))

    await app.request('/guarded')
    await app.request('/guarded')

    expect(refreshCalls).toBe(1)
  })

  it('pauses for an expired session too, without retrying inside a request', async () => {
    refresh = transientFailures['503']
    const { app } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    for (let i = 0; i < 3; i++)
      expect((await app.request('/authState')).status).toBe(503)

    expect(refreshCalls).toBe(1)
  })

  it('gives up on a WorkOS that never answers', async () => {
    refresh = signal => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(signal.reason)))
    const { app, session } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    expect((await app.request('/authState')).status).toBe(503)
    expect(refreshDelays.every(ms => ms <= 3000)).toBe(true)
    expect(session.data.userAuth).toBeDefined()
  })

  it('retries once when two requests refresh the same token at once (429)', async () => {
    const fresh = await token({ age: 0, lifetime: 5 * MINUTE })
    refresh = () => refreshCalls === 1
      ? Response.json({ message: 'contention' }, {
          status: 429,
          headers: { 'Retry-After': '15' },
        })
      : Response.json({
          user: { object: 'user', id: 'user_1' },
          access_token: fresh,
          refresh_token: 'refresh_2',
        })
    const { app } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    expect((await app.request('/authState')).status).toBe(200)
    expect(refreshCalls).toBe(2)
    expect(refreshDelays.every(ms => ms <= 3000)).toBe(true)
  })

  it('keeps a session whose token expires while WorkOS is not answering', async () => {
    const { app, session } = await setup(await token({ age: 5 * MINUTE - 2, lifetime: 5 * MINUTE }))
    refresh = () => {
      const later = Date.now() + 3_000
      vi.spyOn(Date, 'now').mockReturnValue(later)
      vi.setSystemTime(later)
      throw new TypeError('fetch failed')
    }

    try {
      expect((await app.request('/authState')).status).toBe(503)
      expect(session.data.userAuth).toBeDefined()
    }
    finally {
      vi.useRealTimers()
    }
  })

  it('never makes a public route wait on WorkOS', async () => {
    refresh = transientFailures['503']
    const { app } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    expect((await app.request('/public')).status).toBe(200)

    expect(refreshCalls).toBe(0)
  })

  it('keeps an expired session through an outage, without treating it as signed in', async () => {
    refresh = transientFailures['503']
    const { app, session } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    expect((await app.request('/public')).status).toBe(200)
    const res = await app.request('/authState')
    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({ code: 'AUTH_REFRESH_UNAVAILABLE' })
    expect(session.data.userAuth).toBeDefined()

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6_000)
    const fresh = await token({ age: 0, lifetime: 5 * MINUTE })
    refresh = () => Response.json({
      user: { object: 'user', id: 'user_1' },
      access_token: fresh,
      refresh_token: 'refresh_2',
    })
    expect((await app.request('/authState')).status).toBe(200)
    expect(session.data.userAuth?.private).toEqual({ accessToken: fresh, refreshToken: 'refresh_2', sessionId: 'session_1' })
  })

  // WorkOS: everything except 408, 429, 5xx and network errors is terminal.
  it.each<[string, () => Response]>([
    ['invalid_grant', invalidGrant],
    ...['sso_required', 'organization_authentication_methods_required'].map(error =>
      [
        error,
        () => Response.json({ error, error_description: 'x' }, { status: 403 }),
      ] as [string, () => Response]),
    ...['mfa_enrollment', 'organization_selection_required'].map(code =>
      [
        code,
        () => Response.json({ code, message: 'x' }, { status: 403 }),
      ] as [string, () => Response]),
    [
      'an unknown refusal',
      () => Response.json({ message: 'x' }, { status: 400 }),
    ],
  ])('ends the session on %s', async (_name, answer) => {
    refresh = answer
    const { app, session } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    const res = await app.request('/authState')

    await expect(res.json()).resolves.toEqual({ configured: true, userAuth: null, tokens: null })
    expect(session.data.userAuth).toBeUndefined()
  })

  it('keeps sessions when the deployment\'s own API key is refused', async () => {
    refresh = () => Response.json({ message: 'Unauthorized' }, { status: 401 })
    const { app, session } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    expect((await app.request('/authState')).status).toBe(503)
    expect(session.data.userAuth).toBeDefined()
  })

  it('gives the page the access token only', async () => {
    const accessToken = await token({ age: 5, lifetime: 5 * MINUTE })
    const { app } = await setup(accessToken)

    const body = await (await app.request('/authState')).json()

    expect(body).toMatchObject({
      configured: true,
      tokens: { accessToken },
    })
    expect(JSON.stringify(body)).not.toContain('refresh_1')
  })

  it('does not refresh a freshly issued 5-minute token', async () => {
    refresh = invalidGrant
    const { app } = await setup(await token({ age: 5, lifetime: 5 * MINUTE }))

    for (let i = 0; i < 5; i++)
      await app.request('/guarded')

    expect(refreshCalls).toBe(0)
  })

  it('accepts a token from a WorkOS whose clock is slightly ahead', async () => {
    const { app } = await setup(await token({ age: -3, lifetime: 5 * MINUTE }))

    expect((await app.request('/guarded')).status).toBe(200)
  })

  it('still refreshes an hour-long token 20 minutes before it expires', async () => {
    const fresh = await token({ age: 0, lifetime: 60 * MINUTE })
    refresh = () => Response.json({
      user: { object: 'user', id: 'user_1' },
      access_token: fresh,
      refresh_token: 'refresh_2',
    })
    const { app, session } = await setup(await token({ age: 41 * MINUTE, lifetime: 60 * MINUTE }))

    await app.request('/guarded')

    expect(session.data.userAuth?.private.accessToken).toBe(fresh)
  })

  it('takes over the changed profile, and only what a sign-in stores', async () => {
    const fresh = await token({ age: 0, lifetime: 5 * MINUTE })
    refresh = () => Response.json({
      user: {
        object: 'user',
        id: 'user_1',
        email: 'new@example.com',
        first_name: 'New',
        last_name: 'Name',
        profile_picture_url: 'https://example.com/new.png',
        // Would not fit into the cookie.
        metadata: {
          notes: 'x'.repeat(4000),
        },
      },
      access_token: fresh,
      refresh_token: 'refresh_2',
    })
    const { app, session } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))

    const profile = {
      id: 'user_1',
      avatar: 'https://example.com/new.png',
      email: 'new@example.com',
      firstName: 'New',
      fullName: 'New Name',
    }
    const { userAuth } = await (await app.request('/authState')).json() as { userAuth: unknown }
    expect(userAuth).toEqual(profile)
    expect(session.data.userAuth).toEqual({
      ...profile,
      private: { accessToken: fresh, refreshToken: 'refresh_2', sessionId: 'session_1' },
    })
  })

  it('serves public routes when a session outlives the WorkOS configuration', async () => {
    vi.stubEnv('WORKOS_API_KEY', '')
    try {
      const { app } = await setup(await token({ age: 6 * MINUTE, lifetime: 5 * MINUTE }))
      expect((await app.request('/public')).status).toBe(200)
    }
    finally {
      vi.unstubAllEnvs()
    }
  })
})

describe('signing keys', () => {
  it('are shared by requests', async () => {
    const { app } = await setup(await token({ age: 5, lifetime: 60 * MINUTE }))

    for (let i = 0; i < 3; i++)
      expect((await app.request('/guarded')).status).toBe(200)

    expect(jwksCalls).toBe(1)
  })

  it('are fetched again for a token signed with a new one', async () => {
    const { app, session } = await setup(await token({ age: 5, lifetime: 60 * MINUTE }))
    await app.request('/guarded')

    jwksKid = 'k2'
    session.data.userAuth!.private.accessToken = await token({ age: 5, lifetime: 60 * MINUTE, kid: 'k2' })

    expect((await app.request('/guarded')).status).toBe(200)
    expect(jwksCalls).toBe(2)
  })

  it('are fetched again once old, and still used when that fails', async () => {
    const { app } = await setup(await token({ age: 5, lifetime: 60 * MINUTE }))
    await app.request('/guarded')

    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 11 * 60_000)
    jwksDown = true

    for (let i = 0; i < 3; i++)
      expect((await app.request('/guarded')).status).toBe(200)
    expect(jwksCalls).toBe(2)
  })

  it.each(['/guarded', '/authState'])('keep the session on %s when they cannot be fetched and none are cached', async (path) => {
    jwksDown = true
    const { app, session } = await setup(await token({ age: 5, lifetime: 60 * MINUTE }))

    const res = await app.request(path)

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({ code: 'AUTH_REFRESH_UNAVAILABLE' })
    expect(session.data.userAuth).toBeDefined()
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('fetch failed'))
  })

  it('name the missing settings when WorkOS is not configured', async () => {
    vi.stubEnv('WORKOS_API_KEY', '')
    try {
      const { app, session } = await setup(await token({ age: 5, lifetime: 60 * MINUTE }))
      const res = await app.request('/guarded')

      expect(res.status).toBe(503)
      await expect(res.json()).resolves.toMatchObject({
        code: 'AUTH_NOT_CONFIGURED',
        message: expect.stringContaining('WORKOS_API_KEY'),
      })
      expect(session.data.userAuth).toBeDefined()
    }
    finally {
      vi.unstubAllEnvs()
    }
  })
})
