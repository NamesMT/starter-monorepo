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

/** Hono's JWT errors: they carry no status, and their message holds the token. */
const isJwtError = (err: Error) => /^Jwt[A-Z]/.test(err.name)

function toAnswer(err: Error): { status: ContentfulStatusCode, body: { message: string, code: string, detail?: unknown } } {
  // Handling of default Hono's HTTPException
  if (err instanceof HTTPException) {
    return {
      status: err.status,
      // Hono's own middleware throws some without a message, like `bodyLimit`.
      body: err.message
        ? { message: err.message, code: err.name }
        : { message: `Request failed with status ${err.status}`, code: `HTTP_${err.status}` },
    }
  }

  // Handling of custom DetailedError (DetailedError can comes from multiple sources (hono's parseResponse, @namesmt/utils))
  // So we're using a `.name` check here.
  if (err.name === 'DetailedError') {
    const { message, code, name, detail, statusCode } = err as DetailedError
    return {
      status: (statusCode ?? 500) as ContentfulStatusCode,
      body: { message, code: code ?? name, detail },
    }
  }

  // A token that fails verification is a statement about the caller, not about us.
  if (isJwtError(err)) {
    return {
      status: 401,
      body: { message: 'invalid or expired session token', code: err.name },
    }
  }

  // The message may hold details of a provider or a secret.
  return {
    status: 500,
    body: {
      message: isDevelopment
        ? err.message
        : 'Internal server error',
      code: 'INTERNAL_ERROR',
    },
  }
}

export const errorHandler: ErrorHandler<HonoEnv> = (err, c) => {
  const { status, body } = toAnswer(err)

  // By the status we answer: an error's own may be that of another service.
  const log = status >= 500
    ? console.error
    : console.debug
  log(isJwtError(err)
    ? err.name
    : withoutValues(err))

  return c.json(body, status)
}
