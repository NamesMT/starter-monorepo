import { afterEach, expect, it, vi } from 'vitest'
import { startApp } from './signedIn.helper'

const storage = {
  S3_MAIN_BUCKET_URL: 'https://bucket.example.com',
  S3_MAIN_REGION: 'eu-central-1',
  S3_MAIN_ACCESS_KEY_ID: 'key',
  S3_MAIN_SECRET_ACCESS_KEY: 'secret',
}
const emptyBucket = async () => new Response('<ListBucketResult/>')

afterEach(() => {
  vi.useRealTimers()
  vi.doUnmock('std-env')
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('limits each user alone, and only until the period ends', async () => {
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  const { signIn } = await startApp(storage, emptyBucket)
  const [first, second] = [await signIn('user_1'), await signIn('user_2')]
  vi.useFakeTimers({
    toFake: ['Date'],
  })

  for (let i = 0; i < 60; i++)
    expect((await first.storage.$get()).status).toBe(200)

  vi.advanceTimersByTime(15_000)
  const refused = await first.storage.$get()
  expect(refused.status).toBe(429)
  expect(refused.headers.get('Retry-After')).toBe('45')
  await expect(refused.json()).resolves.toEqual({ message: 'Too many requests, try again later', code: 'RATE_LIMITED' })
  expect((await second.storage.$get()).status).toBe(200)

  vi.advanceTimersByTime(45_000)
  expect((await first.storage.$get()).status).toBe(200)
})

it('counts guests by an address only where it can be trusted', async () => {
  vi.spyOn(console, 'debug').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const limit = vi.fn(async (_options: { key: string }) => ({ success: false }))
  const ask = async (address: string) => {
    const { app } = await startApp({ CONVEX_URL: undefined })
    return await app.request('/api/dummy/convexTasks', {
      headers: { 'cf-connecting-ip': address, 'x-forwarded-for': '9.9.9.9' },
    }, {
      RATE_LIMITER: { limit },
    })
  }

  expect((await ask('1.2.3.4')).status).toBe(503)
  expect(limit).not.toHaveBeenCalled()

  vi.doMock('std-env', async original => ({
    ...await original<object>(),
    isWorkerd: true,
  }))
  const refused = await ask('1.2.3.4')
  expect(refused.status).toBe(429)
  expect(refused.headers.get('Retry-After')).toBe('60')
  await ask('2001:db8:1:2:3:4:5:6')
  await ask('2001:db8::1')
  expect(limit.mock.calls.map(([{ key }]) => key)).toEqual([
    'convexTasks:ip:1.2.3.4',
    'convexTasks:ip:2001:db8:1:2',
    'convexTasks:ip:2001:db8',
  ])
})
