import process from 'node:process'
import { describe, expect, it, vi } from 'vitest'

// The committed `.env.dev`: no WorkOS keys, no Convex. This is the `dev:noConvex` first run.
delete process.env.WORKOS_CLIENT_ID
delete process.env.WORKOS_API_KEY
delete process.env.CONVEX_URL
process.env.WORKOS_REDIRECT_URI = 'https://127.0.0.1:3300/api/auth/callback'
process.env.FRONTEND_URL = 'https://127.0.0.1:3300'
process.env.COOKIE_STATE_SECRET = crypto.randomUUID()
process.env.AUTH_COOKIE_SECRET = crypto.randomUUID()

const { app } = await import('#src/app.js')

describe('backend without WorkOS keys', () => {
  it.each([
    '/api',
    '/api/dummy/hello',
    '/api/dummy/greet?name=World',
    '/api/openapi/spec.json',
  ])('serves the public route %s', async (path) => {
    expect((await app.request(path)).status).toBe(200)
  })

  it('reports a signed-out auth state', async () => {
    const res = await app.request('/api/auth/authState')

    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ configured: false, userAuth: null, tokens: null })
  })

  it.each(['/api/auth/login', '/api/auth/callback?code=x', '/api/auth/logout'])('answers %s with a typed error naming the missing env', async (path) => {
    const res = await app.request(path)

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({
      code: 'AUTH_NOT_CONFIGURED',
      message: expect.stringMatching(/WORKOS_CLIENT_ID, WORKOS_API_KEY/),
    })
  })
})

describe('startup report', () => {
  async function startWith(vars: Record<string, string>) {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const key of [
      'WORKOS_CLIENT_ID',
      'WORKOS_API_KEY',
      'WORKOS_REDIRECT_URI',
      'FRONTEND_URL',
    ])
      vi.stubEnv(key, vars[key] ?? '')
    vi.resetModules()
    try {
      await import('#src/app.js')
      return error.mock.calls.map(call => String(call[0]))
    }
    finally {
      vi.unstubAllEnvs()
      error.mockRestore()
    }
  }

  it('names what is missing from a half-finished WorkOS setup', async () => {
    const logged = await startWith({ WORKOS_CLIENT_ID: 'client_test', WORKOS_REDIRECT_URI: 'u' })

    expect(logged).toHaveLength(1)
    expect(logged[0]).toMatch(/WORKOS_API_KEY, FRONTEND_URL/)
  })

  it('stays silent without keys, even with the committed default addresses', async () => {
    expect(await startWith({})).toEqual([])
    expect(await startWith({ WORKOS_REDIRECT_URI: 'https://127.0.0.1:3300/api/auth/callback', FRONTEND_URL: 'https://127.0.0.1:3300' })).toEqual([])
  })

  it('stays silent when everything is set', async () => {
    expect(await startWith({
      WORKOS_CLIENT_ID: 'c',
      WORKOS_API_KEY: 'k',
      WORKOS_REDIRECT_URI: 'u',
      FRONTEND_URL: 'f',
    })).toEqual([])
  })
})
