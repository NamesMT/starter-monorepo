import type { LanguageModel } from 'ai'
import { getErrorMessage, normalizePossibleSDKError } from '../../utils/error'
import { closingParts, overrideStream, streamOf } from './agent'

/** In characters. Keeps a message below Convex's 1 MiB per document, and what one reply writes small. */
export const MAX_REPLY_LENGTH = 100_000

/** Below the 10 minutes Convex gives an action, after which nobody would close the reply. */
export const MAX_REPLY_MS = 5 * 60 * 1000

/** How much a part of the model's stream can add to the stored reply. */
function lengthOf(part: any): number {
  switch (part.type) {
    case 'text-delta':
    case 'reasoning-delta':
    case 'tool-input-delta':
      return part.delta.length
    case 'tool-call':
      // Stored with its result, or an error that quotes the input.
      return 4 * JSON.stringify(part).length
    case 'error':
      return 100 + String(getErrorMessage(normalizePossibleSDKError(part.error))).length
    default:
      return 0
  }
}

/**
 * Ends a reply that gets too long or takes too long, with a note in its text. All steps of the
 * reply count together.
 *
 * `maxOutputTokens` only asks the provider, and a custom one can be anybody's server. The stream is
 * ended rather than aborted, because Convex kills the action over an abort's uncaught error.
 *
 * `onNoOutput` is called when the note is all there is.
 */
export function withReplyLimit(model: LanguageModel, onNoOutput?: () => void): LanguageModel {
  const deadline = Date.now() + MAX_REPLY_MS
  let length = 0
  let isEnded = false

  function end(reason: string) {
    isEnded = true
    console.warn(`[chat] reply stopped: ${reason}`)
    if (!length)
      onNoOutput?.()
    return closingParts(`\n\nError encountered, stream stopped: ${reason}`, 'length')
  }
  const endLate = () => end(`The reply took longer than ${MAX_REPLY_MS / 60_000} minutes`)

  return overrideStream(model, async (doStream) => {
    // A tool call before the end makes the SDK ask for another step.
    if (isEnded) {
      return {
        stream: streamOf(closingParts('', 'length')),
      }
    }

    let timer: ReturnType<typeof setTimeout>
    const result = await Promise.race([
      doStream(),
      new Promise<undefined>((resolve) => { timer = setTimeout(resolve, deadline - Date.now(), undefined) }),
    ]).finally(() => clearTimeout(timer))
    if (!result) {
      return {
        stream: streamOf(endLate()),
      }
    }

    return {
      ...result,
      stream: result.stream.pipeThrough(new TransformStream<any, any>({
        start(controller) {
          timer = setTimeout(() => {
            try {
              endLate().forEach(part => controller.enqueue(part))
              controller.terminate()
            }
            catch {} // The stream failed or was stopped before.
          }, deadline - Date.now())
        },
        transform(part, controller) {
          const added = lengthOf(part)
          if (length + added <= MAX_REPLY_LENGTH) {
            length += added
            controller.enqueue(part)
            return
          }

          clearTimeout(timer)
          end(`The reply is longer than ${MAX_REPLY_LENGTH} characters`).forEach(part => controller.enqueue(part))
          controller.terminate()
        },
        flush: () => clearTimeout(timer),
      })),
    }
  })
}
