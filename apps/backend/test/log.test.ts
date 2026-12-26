/* eslint-disable no-console */
import { inspect } from 'node:util'
import { type } from 'arktype'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { startApp } from './signedIn.helper'

const LEVELS = ['info', 'error', 'debug'] as const

beforeEach(() => {
  for (const level of LEVELS)
    vi.spyOn(console, level).mockImplementation(() => {})
})
afterEach(() => {
  vi.doUnmock('std-env')
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** The app without sign-in, and with a route that takes only a number. */
async function startWithInput() {
  const { app } = await startApp({ WORKOS_CLIENT_ID: '', WORKOS_API_KEY: '' })
  app.get('/api/input', customArktypeValidator('query', type({ after: 'string.numeric' })), c => c.text('OK'))
  return app
}

const linesOf = (level: typeof LEVELS[number]) => vi.mocked(console[level]).mock.calls.map(([line]) => JSON.parse(line))
const wholeLog = () => inspect(LEVELS.map(level => vi.mocked(console[level]).mock.calls), { depth: null, maxStringLength: null })

describe('the request log', () => {
  it('has one line per request, without its query', async () => {
    const { app } = await startApp({})
    const res = await app.request('/api/auth/callback?code=secret-code&state=secret-state')

    expect(linesOf('info')).toEqual([
      {
        level: 'info',
        requestId: res.headers.get('X-Request-Id'),
        method: 'GET',
        path: '/api/auth/callback',
        status: 302,
        durationMs: expect.any(Number),
      },
    ])
    expect(res.headers.get('X-Request-Id')).toMatch(/^[\w-]{36}$/)
    expect(wholeLog()).not.toContain('secret')
  })

  it.each([
    [
      'an error',
      '/api/auth/login',
      503,
      'error',
    ],
    [
      'a refused input',
      '/api/input',
      400,
      'debug',
    ],
  ] as const)('names the request of %s', async (_name, path, status, level) => {
    const app = await startWithInput()
    const res = await app.request(path, {
      headers: { origin: 'https://127.0.0.1:3300' },
    })
    const requestId = res.headers.get('X-Request-Id')

    expect(res.status).toBe(status)
    expect(requestId).toBeTruthy()
    // Or a site on another host could not read it.
    expect(res.headers.get('Access-Control-Expose-Headers')).toBe('X-Request-Id')
    expect(linesOf('info')).toMatchObject([
      { requestId, path, status },
    ])
    expect(linesOf(level)).toMatchObject([
      {
        level,
        requestId,
        method: 'GET',
        path,
      },
    ])
  })

  it('names the request when WorkOS refuses a sign-in', async () => {
    const { app } = await startApp({})
    // Before the client of WorkOS exists, which keeps it.
    vi.stubGlobal('fetch', async () => Response.json({ error: 'invalid_grant' }, { status: 400 }))
    const login = await app.request('/api/auth/login')
    const state = new URL(login.headers.get('location')!).searchParams.get('state')
    const res = await app.request(`/api/auth/callback?code=secret-code&state=${state}`, {
      headers: {
        cookie: login.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; '),
      },
    })

    expect(linesOf('error')).toMatchObject([
      {
        requestId: res.headers.get('X-Request-Id'),
        path: '/api/auth/callback',
        error: expect.stringContaining('invalid_grant'),
      },
    ])
    expect(wholeLog()).not.toContain('secret-code')
  })

  it('keeps an id from in front, unless it is unsafe', async () => {
    const { app } = await startApp({})
    const idFor = async (id: string) => (await app.request('/api', {
      headers: { 'X-Request-Id': id },
    })).headers.get('X-Request-Id')

    expect(await idFor('from-proxy_1')).toBe('from-proxy_1')
    expect(await idFor('a" b')).not.toContain('a" b')
    expect((await idFor('a'.repeat(300)))!.length).toBeLessThan(300)
  })

  it('is readable text in development, where a path cannot add lines', async () => {
    vi.doMock('std-env', async importOriginal => ({
      ...await importOriginal<object>(),
      isDevelopment: true,
    }))
    const app = await startWithInput()
    const res = await app.request('/api/a%0Ab?token=secret')
    const id = res.headers.get('X-Request-Id')
    await app.request('/api/input')

    expect(vi.mocked(console.info).mock.calls[0]![0]).toMatch(new RegExp(`^GET /api/a%0Ab 404 \\d+ms \\[${id}\\]$`))
    expect(vi.mocked(console.debug).mock.calls[0]![0]).toMatch(/^GET \/api\/input \[[\w-]+\] DetailedError: Validation failed\n/)
  })

  it('works on AWS Lambda', async () => {
    await startApp({})
    const { handler } = await import('#src/aws.js')
    const res = await (handler as any)({
      version: '2.0',
      rawPath: '/api/x',
      rawQueryString: 'token=secret',
      headers: { host: 'app.example.com' },
      requestContext: {
        domainName: 'app.example.com',
        http: { method: 'GET', path: '/api/x' },
      },
    }, {})

    expect(linesOf('info')).toMatchObject([
      { path: '/api/x', status: 404, requestId: res.headers['x-request-id'] },
    ])
    expect(wholeLog()).not.toContain('secret')
  })
})

describe('the error log', () => {
  it('does not repeat a refused input', async () => {
    const app = await startWithInput()
    const res = await app.request('/api/input?after=secret')

    expect(res.status).toBe(400)
    expect(linesOf('debug')).toMatchObject([
      {
        error: expect.stringContaining('Validation failed'),
      },
    ])
    expect(wholeLog()).not.toContain('secret')
  })

  it('leaves out the queries and tokens in the errors of others', async () => {
    const token = 'eyJhbGciOiJub25lIn0.eyJzdWIiOiJzZWNyZXQifQ.secret'
    const { app } = await startApp({})
    app.get('/api/boom', () => {
      throw new Error('Failed: https://api.example.com/v1/x?key=secret', {
        cause: new Error(`Bearer ${token} refused`),
      })
    })
    await app.request('/api/boom')

    const [{ error }] = linesOf('error')
    expect(error).toContain('Failed: https://api.example.com/v1/x\n')
    expect(error).toContain('Bearer <token> refused')
    expect(error).not.toContain('secret')
  })
})
