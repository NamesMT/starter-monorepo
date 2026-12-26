import { createEmulator } from '@workos/emulate'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

/** WorkOS's own emulator, as `pnpm run dev:auth` starts it. */
let emulator: Awaited<ReturnType<typeof createEmulator>>
beforeAll(async () => {
  emulator = await createEmulator({
    port: 0,
    seed: {
      users: [
        { email: 'ann@example.com', first_name: 'Ann' },
      ],
    },
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})
afterAll(() => emulator.close())

async function startApp(NODE_ENV: string | undefined) {
  vi.resetModules()
  for (const [name, value] of Object.entries({
    NODE_ENV,
    WORKOS_CLIENT_ID: 'client_local',
    WORKOS_API_KEY: emulator.apiKey,
    WORKOS_API_URL: emulator.url,
    WORKOS_REDIRECT_URI: 'https://127.0.0.1:3300/api/auth/callback',
  }))
    vi.stubEnv(name, value)
  return (await import('#src/app.js')).app
}

const cookieOf = (res: Response) => res.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ')

describe('sign-in against WorkOS\'s emulator', () => {
  it('works in development, and signing out ends the session there', async () => {
    const app = await startApp('development')

    const login = await app.request('/api/auth/login')
    const authorize = await fetch(login.headers.get('location')!, { redirect: 'manual' })
    const { pathname, search } = new URL(authorize.headers.get('location')!)
    const callback = await app.request(`${pathname}${search}`, {
      headers: {
        cookie: cookieOf(login),
      },
    })
    const headers = {
      cookie: cookieOf(callback),
    }

    const authState = await app.request('/api/auth/authState', { headers })
    expect(await authState.json()).toMatchObject({
      configured: true,
      userAuth: { email: 'ann@example.com', firstName: 'Ann' },
    })

    const logout = await app.request('/api/auth/logout', { headers })
    expect(new URL(logout.headers.get('location')!).origin).toBe(emulator.url)
  })

  it.each(['production', undefined, 'staging'])('is refused when NODE_ENV is %s', async (NODE_ENV) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const app = await startApp(NODE_ENV)

    expect(error.mock.calls.flat()).toContainEqual(expect.stringContaining('WORKOS_API_URL is only for development'))
    expect(await (await app.request('/api/auth/authState')).json()).toMatchObject({ configured: false })
    for (const path of ['login', 'callback?code=x', 'logout']) {
      const res = await app.request(`/api/auth/${path}`)
      expect(res.status).toBe(503)
      expect(await res.json()).toMatchObject({ code: 'AUTH_NOT_CONFIGURED' })
    }
  })
})
