import { streamText } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { withProviderErrorInStream } from './agent'

/**
 * Regression guard for the empty-message bug.
 *
 * AI SDK v7 rejects its internal result promises with `NoOutputGeneratedError` when a
 * model stream produces no output (e.g. a provider error). In Convex that rejection is
 * fatal and used to tear down the HTTP action right after the `start` chunk, leaving the
 * assistant message empty. The wrapper must make the failure a part of the stream, so that it
 * finishes and the error is delivered.
 */
describe('withProviderErrorInStream', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('finishes the stream with the failure in it, and without words of the model', async () => {
    const onError = vi.fn()

    const model = new MockLanguageModelV4({
      doStream: async () => { throw new Error('User not found.') },
    })

    const result = streamText({
      model: withProviderErrorInStream(model),
      prompt: 'hi',
      onError: ({ error }) => onError(String(error)),
    })

    await expect(result.text).resolves.toBe('')
    expect(onError.mock.calls).toEqual([
      ['Error: User not found.'],
    ])
    await expect(result.finishReason).resolves.toBe('error')
  })

  it('passes through a successful stream untouched', async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: 'stream-start', warnings: [] })
            controller.enqueue({ type: 'text-start', id: '1' })
            controller.enqueue({ type: 'text-delta', id: '1', delta: 'Hello' })
            controller.enqueue({ type: 'text-delta', id: '1', delta: ' world' })
            controller.enqueue({ type: 'text-end', id: '1' })
            controller.enqueue({
              type: 'finish',
              finishReason: { unified: 'stop', raw: 'stop' },
              usage: {
                inputTokens: {
                  total: 1,
                  noCache: 1,
                  cacheRead: 0,
                  cacheWrite: 0,
                },
                outputTokens: { total: 2, text: 2, reasoning: 0 },
              },
            })
            controller.close()
          },
        }),
      }),
    })

    const result = streamText({
      model: withProviderErrorInStream(model),
      prompt: 'hi',
    })

    await expect(result.text).resolves.toBe('Hello world')
  })
})
