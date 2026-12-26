/* eslint-disable no-console */
import type { Context } from 'hono'
import type { HonoEnv } from '#src/types.js'
import { inspect } from 'node:util'
import { isDevelopment } from 'std-env'
import { appFactory } from './factory.js'

type Level = 'debug' | 'info' | 'error'

/** One line of JSON for the host's log search, readable text in development. */
function write(level: Level, c: Context<HonoEnv>, fields: { status?: number, durationMs?: number, error?: string }) {
  const requestId = c.get('requestId')
  const { method, url } = c.req
  // Without the query, which may hold a sign-in code or a token. Not `c.req.path`: it is decoded, so it could add lines.
  const path = url.replace(/^\w+:\/\/[^/?#]*/, '').replace(/[?#].*/, '')

  if (!isDevelopment) {
    return console[level](JSON.stringify({
      level,
      requestId,
      method,
      path,
      ...fields,
    }))
  }

  const { status, durationMs, error } = fields
  console[level](error === undefined
    ? `${method} ${path} ${status} ${durationMs}ms [${requestId}]`
    : `${method} ${path} [${requestId}] ${error}`)
}

/** Logs each request once, when its answer starts. */
export const requestLog = appFactory.createMiddleware(async (c, next) => {
  const start = performance.now()
  await next()
  write('info', c, {
    status: c.res.status,
    durationMs: Math.round(performance.now() - start),
  })
})

/** Hono's JWT errors: they carry no status, and their message holds the token. */
export const isJwtError = (err: Error) => /^Jwt[A-Z]/.test(err.name)

function describeError(err: unknown) {
  if (!(err instanceof Error))
    return String(err)

  if (isJwtError(err))
    return err.name

  // A failed query of Drizzle's: its message and its cause hold the values, such as a user's text.
  if ('query' in err && 'params' in err) {
    const cause = err.cause as { code?: string, message?: string } | undefined
    return `Failed query (${cause?.code ?? cause?.message}): ${err.query}`
  }

  return inspect(err)
}

/** Logs an error with the request it belongs to. Use it instead of `console.error` wherever there is a request. */
export function logError(c: Context<HonoEnv>, err: unknown, level: 'debug' | 'error' = 'error') {
  const error = describeError(err)
    // Addresses in the messages of other libraries.
    .replace(/(\w:\/\/[^\s?#'"]*)\?[^\s'"]*/g, '$1')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '<token>')
  write(level, c, { error })
}
