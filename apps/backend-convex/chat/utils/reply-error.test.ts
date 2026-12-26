import { APICallError } from '@ai-sdk/provider'
import { expect, it } from 'vitest'
import { toReplyError } from './reply-error'

function apiError(statusCode?: number, message = 'said') {
  return new APICallError({
    message,
    url: '',
    requestBodyValues: undefined,
    statusCode,
  })
}

it.each([
  [
    apiError(401),
    'apiKey',
  ],
  [
    apiError(400, 'API key not valid. Please pass a valid API key.'),
    'apiKey',
  ],
  [
    apiError(400),
    'refused',
  ],
  [
    apiError(413),
    'refused',
  ],
  [
    apiError(429),
    'rateLimited',
  ],
  [
    { code: 429, message: 'said' },
    'rateLimited',
  ],
  [
    apiError(503),
    'unavailable',
  ],
  [
    apiError(),
    'unavailable',
  ],
  [
    Object.assign(new Error('said'), { name: 'TimeoutError' }),
    'timedOut',
  ],
  [
    apiError(402),
    'unknown',
  ],
  [
    { code: 'overloaded', message: 'said' },
    'unknown',
  ],
])('knows what kind of failure %s is', (error, code) => {
  expect(toReplyError(error)).toEqual({ code, detail: (error as Error).message })
})

it.each([
  ['a text', 'said', 'said'],
  [
    'an object without a message',
    { type: 'x' },
    '{"type":"x"}',
  ],
  ['nothing', undefined, 'Unknown error'],
])('has a detail for %s', (_name, error, detail) => {
  expect(toReplyError(error)).toEqual({ code: 'unknown', detail })
})

it('cuts a long detail without leaving half an emoji, which cannot be stored', () => {
  expect(toReplyError(`${'x'.repeat(999)}😀`).detail).toBe('x'.repeat(999))
})
