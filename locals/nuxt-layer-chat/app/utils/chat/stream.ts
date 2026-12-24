import type { ChatStreamChunk } from '@local/common/src/chatStream'
import { EventSourceParserStream } from 'eventsource-parser/stream'

/** The chunks of the chat endpoint's response, which are JSON in server-sent events. */
export async function* readChatStream(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatStreamChunk> {
  const reader = body
    .pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>)
    .pipeThrough(new EventSourceParserStream())
    .getReader()

  try {
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      if (read.value.data === '[DONE]')
        continue

      let chunk: ChatStreamChunk
      try {
        chunk = JSON.parse(read.value.data)
      }
      catch (error) {
        console.warn('Failed to parse chat stream event:', error)
        continue
      }
      yield chunk
    }
  }
  finally {
    // Cancelled, so that leaving the loop early also closes the response.
    await reader.cancel().catch(() => {})
  }
}

/**
 * Runs `flush` at most once per interval, which is asked for each time: rendering a message costs more
 * the longer it gets.
 */
export function createFlusher(flush: () => void, getInterval: () => number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  let lastFlushAt = 0

  function cancel() {
    clearTimeout(timer)
    timer = undefined
  }

  function run() {
    cancel()
    lastFlushAt = Date.now()
    flush()
  }

  function schedule() {
    const wait = getInterval() - (Date.now() - lastFlushAt)
    if (wait <= 0)
      run()
    else
      timer ??= setTimeout(run, wait)
  }

  return { schedule, cancel }
}
