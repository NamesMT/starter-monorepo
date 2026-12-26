import type { CHAT_ERROR_CODES, ChatReplyError } from '@local/common/src/chat'
import { getErrorMessage, normalizePossibleSDKError } from '../../utils/error'

/** In characters. A provider can send any length. */
const MAX_DETAIL_LENGTH = 1000

function codeOf(error: any, detail: string): typeof CHAT_ERROR_CODES[number] {
  if (error?.name === 'TimeoutError')
    return 'timedOut'
  if (error?.name === 'AI_UnsupportedFunctionalityError')
    return 'refused'

  // Some providers stream their error as an object with the status as its code.
  const status = error?.statusCode ?? error?.code
  // Google answers 400 to a wrong key.
  if (status === 401 || (status === 400 && /api key/i.test(detail)))
    return 'apiKey'
  if (status === 429)
    return 'rateLimited'
  if ([400, 413, 415, 422].includes(status))
    return 'refused'
  if (status >= 500 || (error?.name === 'AI_APICallError' && !status))
    return 'unavailable'
  return 'unknown'
}

/** What is stored and shown of a failed model call. Give it only errors that went through `withCleanErrors`. */
export function toReplyError(error: unknown): ChatReplyError {
  const message = getErrorMessage(normalizePossibleSDKError(error ?? 'Unknown error')) as unknown
  const detail = (typeof message === 'string'
    ? message
    : JSON.stringify(message) ?? String(message))
    .slice(0, MAX_DETAIL_LENGTH)
    // Half an emoji cannot be stored.
    .replace(/[\uD800-\uDBFF]$/, '')

  return {
    code: codeOf(error, detail),
    detail,
  }
}
