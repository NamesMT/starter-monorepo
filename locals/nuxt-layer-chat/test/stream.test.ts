import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createFlusher, readChatStream } from '../app/utils/chat/stream'

describe('readChatStream', () => {
  function stream(parts: Uint8Array[]) {
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        const part = parts.shift()
        if (part)
          controller.enqueue(part)
        else
          controller.close()
      },
    })
  }

  async function read(body: ReadableStream<Uint8Array>) {
    const chunks = []
    for await (const chunk of readChatStream(body))
      chunks.push(chunk)
    return chunks
  }

  const hello = { type: 'text-delta', delta: 'xin chào 😀' }
  const finish = { type: 'finish' }
  const bytes = new TextEncoder().encode(`data: ${JSON.stringify(hello)}\n\ndata: ${JSON.stringify(finish)}\n\ndata: [DONE]\n\n`)

  it('reads events cut anywhere, also inside a character', async () => {
    expect(await read(stream([bytes]))).toEqual([hello, finish])
    expect(await read(stream(Array.from(bytes, byte => Uint8Array.of(byte))))).toEqual([hello, finish])
  })

  it('skips an event it cannot read', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const broken = new TextEncoder().encode('data: {"type":\n\n')

    expect(await read(stream([broken, bytes]))).toEqual([hello, finish])
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('closes the response when its reader stops early', async () => {
    const onCancel = vi.fn()
    const endless = new ReadableStream<Uint8Array>({
      pull: controller => controller.enqueue(bytes),
      cancel: onCancel,
    })

    const chunks = readChatStream(endless)
    expect((await chunks.next()).value).toEqual(hello)
    await chunks.return(undefined)
    await vi.waitFor(() => expect(onCancel).toHaveBeenCalledOnce())
  })
})

describe('createFlusher', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('flushes at once, then once per interval, and not after a cancel', () => {
    const flush = vi.fn()
    const { schedule, cancel } = createFlusher(flush, () => 100)

    schedule()
    expect(flush).toHaveBeenCalledTimes(1)

    schedule()
    schedule()
    vi.advanceTimersByTime(99)
    expect(flush).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(1)
    expect(flush).toHaveBeenCalledTimes(2)

    schedule()
    cancel()
    vi.advanceTimersByTime(1000)
    expect(flush).toHaveBeenCalledTimes(2)
  })
})
