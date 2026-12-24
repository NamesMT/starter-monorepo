import process from 'node:process'
import { localeCodes } from '@local/locales/src/index'
import { describe, expect, it, vi } from 'vitest'

process.env.FRONTEND_URL ||= 'https://127.0.0.1:3300'
process.env.COOKIE_STATE_SECRET = crypto.randomUUID()
process.env.AUTH_COOKIE_SECRET = crypto.randomUUID()
// Keep the Convex-dependent route on its graceful (Convex-less) path.
delete process.env.CONVEX_URL

const { app } = await import('#src/app.js')

describe('backend runtime', () => {
  it('answers the /api health check', async () => {
    const res = await app.request('/api')

    expect(res.status).toBe(200)
    await expect(res.text()).resolves.toBe('OK')
  })

  it('keeps answers out of shared caches', async () => {
    for (const path of ['/api/auth/authState', '/api/unknown', '/api/dummy/greet'])
      expect((await app.request(path)).headers.get('Cache-Control'), path).toBe('private, no-store')
  })

  it('refuses a large body before reading it', async () => {
    const res = await app.request('/api/dummy/grammy', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '5000001' },
      body: '{}',
    })

    expect(res.status).toBe(413)
  })

  it('greets from /api/dummy/hello without requiring Convex', async () => {
    const res = await app.request('/api/dummy/hello')

    expect(res.status).toBe(200)
    await expect(res.text()).resolves.toContain('Hello from i18n and Hono')
  })

  it('greets the validated query name at /api/dummy/greet', async () => {
    const res = await app.request('/api/dummy/greet?name=World')

    expect(res.status).toBe(200)
    await expect(res.text()).resolves.toBe('Hello World!')
  })

  it('honours the locale query at /api/dummy/greet', async () => {
    const res = await app.request('/api/dummy/greet?name=World&locale=vi')

    expect(res.status).toBe(200)
    await expect(res.text()).resolves.toBe('Xin chào World!')
  })

  it('accepts every locale from the shared list, not just the first two', async () => {
    for (const locale of localeCodes) {
      const res = await app.request(`/api/dummy/greet?name=World&locale=${encodeURIComponent(locale)}`)

      expect(res.status, `${locale} should be accepted`).toBe(200)
      await expect(res.text()).resolves.toMatch(/^.+ World!$/)
    }
  })

  it('rejects a locale that is not in the shared list', async () => {
    const res = await app.request('/api/dummy/greet?name=World&locale=xx')

    expect(res.status).toBe(400)
  })

  it('rejects a missing name through the error handler', async () => {
    const res = await app.request('/api/dummy/greet')

    expect(res.status).toBe(400)
    const body = (await res.json()) as { message?: string }
    expect(body.message).toBe('Validation failed')
  })

  it('returns the API 404 body for unknown /api paths', async () => {
    const res = await app.request('/api/does-not-exist')

    expect(res.status).toBe(404)
    await expect(res.text()).resolves.toBe('four-o-four')
  })

  it('answers a CORS preflight for the configured frontend origin', async () => {
    const res = await app.request('/api', {
      method: 'OPTIONS',
      headers: {
        'origin': 'https://127.0.0.1:3300',
        'access-control-request-method': 'GET',
      },
    })

    expect(res.headers.get('access-control-allow-origin')).toBe('https://127.0.0.1:3300')
    expect(res.headers.get('access-control-allow-credentials')).toBe('true')
  })

  it('names the setting that a route misses', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('/api/dummy/convexTasks')

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({
      code: 'CONVEX_NOT_CONFIGURED',
      message: expect.stringContaining('CONVEX_URL'),
    })
  })

  it('does not tell the caller what went wrong inside', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubEnv('CONVEX_URL', 'secret-address')
    const res = await app.request('/api/dummy/convexTasks')
    vi.unstubAllEnvs()

    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toEqual({ message: 'Internal server error', code: 'INTERNAL_ERROR' })
  })
})

it.each([
  ['COOKIE_STATE_SECRET', undefined],
  ['AUTH_COOKIE_SECRET', 'short'],
  ['AUTH_COOKIE_SECRET', process.env.COOKIE_STATE_SECRET],
] as const)('refuses invalid cookie configuration for %s', async (key, value) => {
  vi.stubEnv(key, value)
  try {
    const response = await app.request('/api')
    expect(response.status).toBe(500)
    expect(response.headers.has('set-cookie')).toBe(false)
    // The README tells people to look for this message.
    await expect(response.json()).resolves.toEqual({ message: 'Invalid session configuration', code: 'SESSION_NOT_CONFIGURED' })
    // Pages need no session.
    expect((await app.request('/some/page')).status).toBe(404)
  }
  finally {
    vi.unstubAllEnvs()
  }
})
