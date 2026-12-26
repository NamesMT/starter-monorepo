import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { errorHandler } from '#src/helpers/error.js'
import { appFactory } from '#src/helpers/factory.js'
import { rateLimit } from '#src/helpers/rate-limit.js'

const host = vi.hoisted(() => ({ isWorkerd: false }))
vi.mock('std-env', async original => ({
  ...await original<object>(),
  get isWorkerd() { return host.isWorkerd },
}))

/** Asks as this user, or as a guest. */
function ask(userId?: string, headers = {}, bindings = {}) {
  return appFactory.createApp()
    .onError(errorHandler)
    .use(async (c, next) => {
      c.set('backend-auth', {
        data: {
          userAuth: userId && { id: userId },
        },
      } as any)
      await next()
    })
    .get('/', rateLimit('test'), c => c.text('OK'))
    .request('/', { headers }, bindings)
}

beforeEach(() => {
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})
afterEach(() => {
  host.isWorkerd = false
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('limits each user alone, and only until the period ends', async () => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })

  for (let i = 0; i < 60; i++)
    expect((await ask('user_1')).status).toBe(200)

  vi.advanceTimersByTime(15_000)
  const refused = await ask('user_1')
  expect(refused.status).toBe(429)
  expect(refused.headers.get('Retry-After')).toBe('45')
  await expect(refused.json()).resolves.toEqual({ message: 'Too many requests, try again later', code: 'RATE_LIMITED' })
  expect((await ask('user_2')).status).toBe(200)

  vi.advanceTimersByTime(45_000)
  expect((await ask('user_1')).status).toBe(200)
})

it('counts guests by an address only where it can be trusted', async () => {
  const limit = vi.fn(async (_options: { key: string }) => ({ success: false }))
  const askFrom = (address: string) => ask(undefined, { 'cf-connecting-ip': address, 'x-forwarded-for': '9.9.9.9' }, {
    RATE_LIMITER: { limit },
  })

  expect((await askFrom('1.2.3.4')).status).toBe(200)
  expect(limit).not.toHaveBeenCalled()

  host.isWorkerd = true
  const refused = await askFrom('1.2.3.4')
  expect(refused.status).toBe(429)
  expect(refused.headers.get('Retry-After')).toBe('60')
  await askFrom('2001:db8:1:2:3:4:5:6')
  await askFrom('2001:db8::1')
  expect(limit.mock.calls.map(([{ key }]) => key)).toEqual([
    'test:ip:1.2.3.4',
    'test:ip:2001:db8:1:2',
    'test:ip:2001:db8',
  ])
})
