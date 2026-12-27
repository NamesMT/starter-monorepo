import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { startApp } from './signedIn.helper'

beforeEach(() => {
  for (const level of ['info', 'error', 'debug'] as const)
    vi.spyOn(console, level).mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const report = { error: 'TypeError: x is undefined\n    at a (https://site.test/_nuxt/a.js:1:2)', page: '/orders/:id()', build: 'b1' }

async function start() {
  const { app } = await startApp({})
  return (body: object) => app.request('/api/clientErrors', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': 'Firefox' },
    body: JSON.stringify(body),
  })
}
const lines = () => vi.mocked(console.error).mock.calls.map(([line]) => JSON.parse(line))

it('logs an error of the site, marked as such', async () => {
  const send = await start()
  const res = await send(report)

  expect(res.status).toBe(204)
  expect(lines()).toEqual([
    {
      level: 'error',
      requestId: res.headers.get('X-Request-Id'),
      method: 'POST',
      path: '/api/clientErrors',
      error: report.error,
      browser: { page: '/orders/:id()', build: 'b1', userAgent: 'Firefox' },
    },
  ])
})

it('leaves out queries, tokens, API keys and control characters', async () => {
  const send = await start()
  await send({ ...report, page: '/\u009B2J', error: 'Failed: https://site.test/chat/a?lockerKey=secret and https://site.test/#secret, eyJhbGci.eyJzdWIi.secret, sk-proj-secret0123456789 \u001B[2J' })

  const [{ error, browser }] = lines()
  expect(browser.page).toBe('/ 2J')
  expect(error).toBe('Failed: https://site.test/chat/a and https://site.test/ <token>, <key>  [2J')
})

it('refuses what is no report', async () => {
  const send = await start()
  expect((await send({
    ...report,
    error: 'x'.repeat(4001),
  })).status).toBe(400)
  expect((await send({ ...report, error: '' })).status).toBe(400)
  expect((await send({ error: 'x' })).status).toBe(400)
  expect(lines()).toEqual([])
})

it('limits all guests together where their address is unknown', async () => {
  const send = await start()
  for (let i = 0; i < 60; i++)
    expect((await send(report)).status).toBe(204)

  expect((await send(report)).status).toBe(429)
  expect(lines()).toHaveLength(60)
})
