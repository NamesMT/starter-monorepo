import process from 'node:process'
import { describe, expect, it, vi } from 'vitest'
import { app } from '#src/app.js'

app.get('/api/broken', () => {
  throw new Error('secret')
})

describe('backend runtime', () => {
  it('answers the /api health check', async () => {
    const res = await app.request('/api')

    expect(res.status).toBe(200)
    await expect(res.text()).resolves.toBe('OK')
  })

  it('keeps answers out of shared caches', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const path of ['/api/auth/authState', '/api/unknown', '/api/broken'])
      expect((await app.request(path)).headers.get('Cache-Control'), path).toBe('private, no-store')
  })

  it('refuses a large body before reading it', async () => {
    const res = await app.request('/api/unknown', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'Content-Length': '5000001' },
      body: '{}',
    })

    expect(res.status).toBe(413)
    await expect(res.json()).resolves.toEqual({ message: 'Request failed with status 413', code: 'HTTP_413' })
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

  it('does not tell the caller what went wrong inside', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const res = await app.request('/api/broken')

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
