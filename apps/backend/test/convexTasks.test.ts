import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '#src/app.js'

vi.mock('std-env', async original => ({
  ...await original<object>(),
  isWorkerd: true,
}))

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('/api/dummy/convexTasks', () => {
  it('names the missing setting', async () => {
    vi.stubEnv('CONVEX_URL', undefined)
    const res = await app.request('/api/dummy/convexTasks', {}, {})

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({
      code: 'CONVEX_NOT_CONFIGURED',
      message: expect.stringContaining('CONVEX_URL'),
    })
  })

  it('does not repeat an invalid address', async () => {
    vi.stubEnv('CONVEX_URL', 'secret-address')
    const res = await app.request('/api/dummy/convexTasks', {}, {})

    expect(res.status).toBe(500)
    await expect(res.json()).resolves.toEqual({ message: 'Internal server error', code: 'INTERNAL_ERROR' })
  })

  it('limits guests', async () => {
    const limit = vi.fn(async () => ({ success: false }))
    const res = await app.request('/api/dummy/convexTasks', {
      headers: { 'cf-connecting-ip': '1.2.3.4' },
    }, {
      RATE_LIMITER: { limit },
    })

    expect(res.status).toBe(429)
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: 'convexTasks:ip:1.2.3.4' })
  })
})
