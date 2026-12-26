import { afterEach, describe, expect, it, vi } from 'vitest'
import { startApp } from './signedIn.helper'

const SITE = 'https://127.0.0.1:3300'
const FAILED = `${SITE}/?signIn=failed`

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** A browser: it keeps the cookies between requests. */
async function startBrowser() {
  const { app } = await startApp({})
  const cookies = new Map<string, string>()

  async function get(path: string) {
    const res = await app.request(path, {
      headers: {
        cookie: [...cookies].map(cookie => cookie.join('=')).join('; '),
      },
    })
    for (const cookie of res.headers.getSetCookie()) {
      const [, name, value] = cookie.match(/^([^=]+)=([^;]*)/)!
      cookies.set(name!, value!)
    }
    return res
  }

  return {
    cookies,
    get,
    /** The `state` that WorkOS would send back. */
    async startSignIn(path?: string) {
      const res = await get(`/api/auth/login${path === undefined
        ? ''
        : `?path=${encodeURIComponent(path)}`}`)
      expect(res.status).toBe(302)
      return new URL(res.headers.get('location')!).searchParams.get('state')!
    },
    async finish(query: Record<string, string>) {
      const res = await get(`/api/auth/callback?${new URLSearchParams(query)}`)
      expect(res.status).toBe(302)
      return res.headers.get('location')
    },
    async user() {
      const { userAuth } = await (await get('/api/auth/authState')).json() as { userAuth: { id: string } | null }
      return userAuth?.id
    },
  }
}

const cookieOf = (res: Response) => res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')

/** Signs in as a browser does, and returns what the page is then told. */
async function signIn(claims?: Record<string, unknown>) {
  const { app } = await startApp({}, undefined, claims)

  const login = await app.request('/api/auth/login?path=/test')
  const state = new URL(login.headers.get('location')!).searchParams.get('state')
  const callback = await app.request(`/api/auth/callback?code=user_1&state=${state}`, {
    headers: {
      cookie: cookieOf(login),
    },
  })
  expect(callback.headers.get('location')).toBe('https://127.0.0.1:3300/test')

  const authState = await app.request('/api/auth/authState', {
    headers: {
      cookie: cookieOf(callback),
    },
  })
  return await authState.json()
}

describe('a whole sign-in', () => {
  // Which one WorkOS uses is a setting of the environment.
  it.each([
    ['the client', 'https://api.workos.com/user_management/client_test'],
    ['another application of the environment', 'https://api.workos.com/user_management/client_environment'],
    ['only WorkOS', 'https://api.workos.com'],
    ['a custom domain', 'https://auth.example.com'],
  ])('works when the token issuer names %s', async (_name, iss) => {
    expect(await signIn({ iss, client_id: 'client_test' })).toMatchObject({
      userAuth: { id: 'user_1' },
      tokens: {
        accessToken: expect.any(String),
      },
    })
  })

  it('works with a token that names no client', async () => {
    expect(await signIn({ iss: 'https://api.workos.com' })).toMatchObject({
      userAuth: { id: 'user_1' },
    })
  })

  it('is refused with a token for another client', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})

    expect(await signIn({ iss: 'https://api.workos.com', client_id: 'client_other' })).toMatchObject({ userAuth: null })
  })
})

describe('several sign-ins at once', () => {
  it('finishes each one on its own page, in any order', async () => {
    const browser = await startBrowser()
    const first = await browser.startSignIn('/first')
    const second = await browser.startSignIn('/second')

    expect(await browser.finish({ code: 'user_1', state: first })).toBe(`${SITE}/first`)
    expect(await browser.finish({ code: 'user_1', state: second })).toBe(`${SITE}/second`)
    expect(await browser.user()).toBe('user_1')
  })

  it('remembers the last five', async () => {
    const browser = await startBrowser()
    const states: string[] = []
    for (let i = 0; i < 6; i++)
      states.push(await browser.startSignIn(`/${i}`))

    expect(await browser.finish({ code: 'user_1', state: states[0]! })).toBe(FAILED)
    expect(await browser.finish({ code: 'user_1', state: states[1]! })).toBe(`${SITE}/1`)
    expect(await browser.finish({ code: 'user_1', state: states[5]! })).toBe(`${SITE}/5`)
  })

  it('keeps the cookie small whatever the paths are', async () => {
    const browser = await startBrowser()
    for (let i = 0; i < 5; i++)
      await browser.startSignIn(`/${i}${'é'.repeat(200)}`)
    const last = await browser.startSignIn('/last')
    expect(browser.cookies.get('backend-auth')!.length).toBeLessThan(1500)
    expect(await browser.finish({ code: 'user_1', state: last })).toBe(`${SITE}/last`)

    const tooLong = await browser.startSignIn(`/${'a'.repeat(5000)}`)
    expect(browser.cookies.get('backend-auth')!.length).toBeLessThan(3000)
    expect(await browser.finish({ code: 'user_1', state: tooLong })).toBe(`${SITE}/`)

    const longQuery = await browser.startSignIn(`/orders?click=${'a'.repeat(700)}#list`)
    expect(await browser.finish({ code: 'user_1', state: longQuery })).toBe(`${SITE}/orders`)
  })
})

describe('a sign-in that cannot finish', () => {
  it('is refused in a browser that did not start it', async () => {
    const other = await startBrowser()
    const state = await other.startSignIn()
    const victim = await startBrowser()
    await victim.startSignIn()

    expect(await victim.finish({ code: 'attacker', state })).toBe(FAILED)
    expect(await victim.finish({ code: 'attacker' })).toBe(FAILED)
    expect(await victim.finish({ code: 'attacker', state: '' })).toBe(FAILED)
    expect(await victim.user()).toBeUndefined()
  })

  it('uses each state once, also when it failed', async () => {
    const browser = await startBrowser()
    const state = await browser.startSignIn('/page')

    expect(await browser.finish({ error: 'access_denied', state })).toBe(`${SITE}/page?signIn=failed`)
    expect(await browser.finish({ code: 'user_1', state })).toBe(FAILED)
    expect(await browser.user()).toBeUndefined()
  })

  it('goes back to the page it came from, with its query', async () => {
    const browser = await startBrowser()
    const state = await browser.startSignIn('/page?tab=2#part')

    expect(await browser.finish({ state })).toBe(`${SITE}/page?tab=2&signIn=failed#part`)
  })

  it('goes back when WorkOS refuses the code', async () => {
    const browser = await startBrowser()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => Response.json({ error: 'invalid_grant' }, { status: 400 }))
    const state = await browser.startSignIn('/page')

    expect(await browser.finish({ code: 'old', state })).toBe(`${SITE}/page?signIn=failed`)
    expect(await browser.user()).toBeUndefined()
  })

  it.each([
    '//evil.test',
    '/\\evil.test',
    '@evil.test',
    'https://evil.test',
    '.evil.test',
  ])('never leaves the site for %s', async (path) => {
    const browser = await startBrowser()
    const locations = [
      await browser.finish({ code: 'user_1', state: await browser.startSignIn(path) }),
      await browser.finish({ error: 'access_denied', state: await browser.startSignIn(path) }),
    ]

    expect(locations.map(location => new URL(location!).origin)).toEqual([SITE, SITE])
  })
})

it('goes to the site when the finished callback is loaded again', async () => {
  const browser = await startBrowser()
  const state = await browser.startSignIn('/page')
  await browser.finish({ code: 'user_1', state })

  expect(await browser.finish({ code: 'user_2', state })).toBe(`${SITE}/`)
  expect(await browser.user()).toBe('user_1')
})

describe('the address of the site', () => {
  it.each([
    'https://app.example.com',
    'https://app.example.com/',
    'https://APP.example.com:443/base',
  ])('works when written as %s', async (FRONTEND_URL) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app } = await startApp({ FRONTEND_URL })
    const locationOf = async (path: string) => (await app.request(path)).headers.get('location')

    expect(await locationOf('/api/auth/callback')).toBe('https://app.example.com/?signIn=failed')
    expect(await locationOf('/api/auth/logout')).toBe('https://app.example.com/')

    const res = await app.request('/api', {
      headers: { origin: 'https://app.example.com' },
    })
    expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example.com')
  })

  it('opens the API to no site when it is unusable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { app } = await startApp({ FRONTEND_URL: 'app.example.com:443' })
    // What a browser sends for a sandboxed frame.
    const res = await app.request('/api', {
      headers: { origin: 'null' },
    })

    expect(res.status).toBe(200)
    expect(res.headers.get('access-control-allow-origin')).toBeNull()
  })
})
