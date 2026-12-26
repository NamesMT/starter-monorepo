/* eslint-disable no-console */
import type { HonoEnv } from '#src/types.js'
import { DetailedError } from '@namesmt/utils'
import { Hono } from 'hono'
import { parseResponse } from 'hono/client'
import { HTTPException } from 'hono/http-exception'
import { JwtTokenInvalid } from 'hono/utils/jwt/types'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { errorHandler } from '#src/helpers/error.js'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

/** What Hono's client throws for the answer of another service. */
const upstreamError = await parseResponse(Response.json({ internal: 'upstream-detail' }, { status: 401 }) as any)
  .catch((e: Error) => e) as Error

function answerTo(err: Error) {
  return new Hono<HonoEnv>()
    .onError(errorHandler)
    .get('/', () => { throw err })
    .request('/')
}

describe('the error handler', () => {
  it.each([
    [
      'another service\'s 404',
      Object.assign(new Error('x'), { status: 404 }),
      500,
      { message: 'Internal server error', code: 'INTERNAL_ERROR' },
    ],
    [
      'another service\'s answer, read with Hono\'s client',
      upstreamError,
      500,
      { message: 'Internal server error', code: 'INTERNAL_ERROR' },
    ],
    [
      'a DetailedError without a status',
      new DetailedError('x', { code: 'BROKEN' }),
      500,
      { message: 'x', code: 'BROKEN' },
    ],
    [
      'a DetailedError',
      new DetailedError('x', { statusCode: 409, detail: 1 }),
      409,
      { message: 'x', code: 'DetailedError', detail: 1 },
    ],
    [
      'an HTTPException',
      new HTTPException(403, { message: 'x' }),
      403,
      { message: 'x', code: 'Error' },
    ],
    [
      'an HTTPException without a message',
      new HTTPException(413),
      413,
      { message: 'Request failed with status 413', code: 'HTTP_413' },
    ],
  ])('answers %s and logs it by the answered status', async (_name, err, status, body) => {
    const res = await answerTo(err)

    expect(res.status).toBe(status)
    await expect(res.json()).resolves.toEqual(body)
    const [used, unused] = status >= 500
      ? [console.error, console.debug]
      : [console.debug, console.error]
    expect(used).toHaveBeenCalledExactlyOnceWith(expect.stringContaining(err.stack!.split('\n')[0]!.replace(/^\w+: /, '')))
    expect(unused).not.toHaveBeenCalled()
  })

  it('logs only the name of a token error, whose message holds the token', async () => {
    const res = await answerTo(new JwtTokenInvalid('the.secret.token'))

    expect(res.status).toBe(401)
    await expect(res.json()).resolves.toEqual({ message: 'invalid or expired session token', code: 'JwtTokenInvalid' })
    expect(console.debug).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('"error":"JwtTokenInvalid"'))
    expect(vi.mocked(console.debug).mock.calls[0]![0]).not.toContain('secret')
    expect(console.error).not.toHaveBeenCalled()
  })
})
