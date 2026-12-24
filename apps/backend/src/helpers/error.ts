/* eslint-disable no-console */
import type { DetailedError } from '@namesmt/utils'
import type { ErrorHandler } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { HonoEnv } from '#src/types.js'
import { HTTPException } from 'hono/http-exception'
import { isDevelopment } from 'std-env'

/** A failed query of Drizzle's: its message and its cause hold the values, such as a user's text. */
function withoutValues(err: Error) {
  if (!('query' in err && 'params' in err))
    return err
  const cause = err.cause as { code?: string, message?: string } | undefined
  return `Failed query (${cause?.code ?? cause?.message}): ${err.query}`
}

export const errorHandler: ErrorHandler<HonoEnv> = (err, c) => {
  const _e = err as any
  // If Error is not server exception, log to debug only
  if (
    (_e.statusCode && _e.statusCode < 500)
    || (_e.status && _e.status < 500)
  ) {
    console.debug(err)
  }
  else {
    console.error(withoutValues(err))
  }

  // Handling of default Hono's HTTPException
  if (err instanceof HTTPException)
    return c.json({ message: err.message, code: err.name }, err.status)

  // Handling of custom DetailedError (DetailedError can comes from multiple sources (hono's parseResponse, @namesmt/utils))
  // So we're using a `.name` check here.
  if (err.name === 'DetailedError') {
    const { message, code, name, detail, statusCode } = err as DetailedError
    return c.json({ message, code: code ?? name, detail }, (statusCode ?? 500) as ContentfulStatusCode)
  }

  // A token that fails verification is a statement about the caller, not about us. Hono's JWT
  // errors carry no status, so they would otherwise be reported as 500.
  if (/^Jwt[A-Z]/.test(err.name))
    return c.json({ message: 'invalid or expired session token', code: err.name }, 401)

  // The message may hold details of a provider or a secret.
  return c.json({
    message: isDevelopment
      ? err.message
      : 'Internal server error',
    code: 'INTERNAL_ERROR',
  }, 500)
}
