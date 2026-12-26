import type { LanguageModelV4 } from '@ai-sdk/provider'
import { APICallError } from '@ai-sdk/provider'

/** Shorter ones could be ordinary words. */
const MIN_SECRET_LENGTH = 8

/** For providers with a fixed address. A redirect could take the key to another host. */
export const providerFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, { ...init, redirect: 'manual' })
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    // With a status, so that the hosted chain goes on to its next model.
    throw Object.assign(new Error('The provider answered with a redirect, which is not followed'), { statusCode: 502 })
  }
  return response
}

/**
 * The same model, whose errors have neither its key nor what was sent. They are logged, streamed and
 * stored in the thread, which a share link opens.
 */
export function withCleanErrors(model: LanguageModelV4, key: string | undefined): LanguageModelV4 {
  const secret = key?.trim() ?? ''
  const redact = <T>(text: T) => typeof text === 'string' && secret.length >= MIN_SECRET_LENGTH
    ? text.replaceAll(secret, '[key removed]')
    : text

  function clean(error: any): unknown {
    if (error?.name === 'AbortError' || error?.name === 'TimeoutError')
      return error

    if (APICallError.isInstance(error)) {
      return new APICallError({
        message: redact(error.message),
        url: redact(error.url),
        requestBodyValues: undefined,
        statusCode: error.statusCode,
        responseBody: redact(error.responseBody),
        // Say how long to wait before a retry.
        responseHeaders: Object.fromEntries(Object.entries(error.responseHeaders ?? {}).filter(([name]) => name.startsWith('retry-after'))),
        isRetryable: error.isRetryable,
      })
    }

    // Some providers stream their error as text or as an object.
    if (!(error instanceof Error)) {
      return typeof error === 'object' && error !== null
        ? JSON.parse(redact(JSON.stringify(error)))
        : redact(error)
    }

    const { name, message, statusCode } = error as Error & { statusCode?: number }
    return Object.assign(new Error(redact(message)), { name }, statusCode === undefined
      ? {}
      : { statusCode })
  }

  async function run<T>(call: () => PromiseLike<T>): Promise<T> {
    try {
      return await call()
    }
    catch (error) {
      throw clean(error)
    }
  }

  const wrapped: LanguageModelV4 = Object.create(
    Object.getPrototypeOf(model),
    Object.getOwnPropertyDescriptors(model),
  )
  wrapped.doGenerate = options => run(() => model.doGenerate(options))
  wrapped.doStream = async (options) => {
    const result = await run(() => model.doStream(options))
    const reader = result.stream.getReader()
    return {
      ...result,
      stream: new ReadableStream({
        async pull(controller) {
          try {
            const { done, value } = await reader.read()
            if (done)
              return controller.close()
            controller.enqueue(value.type === 'error'
              ? {
                  ...value,
                  error: clean(value.error),
                }
              : value)
          }
          catch (error) {
            controller.error(clean(error))
          }
        },
        cancel: reason => reader.cancel(reason),
      }),
    }
  }
  return wrapped
}
