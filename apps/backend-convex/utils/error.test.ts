import { streamText } from 'ai'
import { afterEach, expect, it, vi } from 'vitest'
import { getAgentModel } from '../chat/utils/agent'
import { normalizePossibleSDKError } from './error'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it.each([
  ['not JSON', 'data: <html>raw reply</html>\n\n'],
  ['not in the expected shape', 'data: {"choices":"raw reply"}\n\n'],
])('does not quote a streamed reply that is %s', async (_name, body) => {
  vi.stubGlobal('fetch', async () => new Response(body, {
    headers: { 'content-type': 'text/event-stream' },
  }))
  const errors: any[] = []
  const { stream } = streamText({
    model: getAgentModel({
      provider: 'custom:x',
      model: 'm',
      custom: { type: 'openai', baseURL: 'https://api.x.com' },
    }),
    prompt: 'hi',
    onError: ({ error }) => { errors.push(error) },
  })
  for await (const _ of stream) { /* only errors matter */ }

  expect(String(errors[0])).toContain('raw reply')
  expect(normalizePossibleSDKError(errors[0]).message).toBe('The provider sent a reply that could not be read')
})
