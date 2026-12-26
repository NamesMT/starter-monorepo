import type { ErrorHandler } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { HonoEnv } from '#src/types.js'
import { DetailedError } from '@namesmt/utils'
import { HTTPException } from 'hono/http-exception'
import { isDevelopment } from 'std-env'
import { isJwtError, logError } from './log.js'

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

  // Only this app's own. Hono's `parseResponse` throws a class of the same name, which holds another service's answer.
  if (err instanceof DetailedError) {
    const { message, code, name, detail, statusCode } = err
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
  logError(c, err, status >= 500
    ? 'error'
    : 'debug')

  return c.json(body, status)
}
