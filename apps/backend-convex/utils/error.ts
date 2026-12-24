import { ConvexError } from 'convex/values'
import { destr } from 'destr'

export function normalizePossibleSDKError(error: any) {
  if (error.name === 'AI_APICallError') {
    return {
      name: 'AI_APICallError',
      message: (destr<any>(error.responseBody)?.error?.message ?? error.message)
        || `The provider answered with status ${error.statusCode}`,
      cause: error.cause,
    }
  }

  // Their messages quote the whole raw reply.
  if (error.name === 'AI_TypeValidationError' || error.name === 'AI_JSONParseError')
    return { name: error.name, message: 'The provider sent a reply that could not be read' }

  return error
}

export function getErrorMessage(error: Error | null) {
  if (error instanceof ConvexError)
    return error.data.msg ?? error.data.message ?? error.data.kind ?? error.data ?? error.name

  return error?.message ?? error
}
