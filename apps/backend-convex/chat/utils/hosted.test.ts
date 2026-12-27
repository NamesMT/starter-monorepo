import { streamText } from 'ai'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getHostedModel } from './agent'
import { resolveHostedModel, usableHostedModels } from './hosted'

const names = [
  'OPENROUTER_API_KEY',
  'GROQ_API_KEY',
  'CLOUDFLARE_ACCOUNT_ID',
  'CLOUDFLARE_AI_TOKEN',
]
let calls: { url: string, auth: string | null, body: any }[]

beforeEach(() => {
  for (const name of names)
    vi.stubEnv(name, '')
  calls = []
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (input: any, init: any) => {
    calls.push({
      url: String(input?.url ?? input),
      auth: new Headers(init.headers).get('authorization'),
      body: JSON.parse(init.body),
    })
    return Response.json({
      error: { message: 'spent' },
    }, { status: 429 })
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('offers only models whose variables are all set', () => {
  expect(usableHostedModels()).toEqual(['auto/free', 'pollinations/openai'])

  vi.stubEnv('GROQ_API_KEY', 'g')
  // Without the account, its token is of no use.
  vi.stubEnv('CLOUDFLARE_AI_TOKEN', 'c')
  expect(usableHostedModels()).toEqual([
    'auto/free',
    'groq/gpt-oss-120b',
    'groq/gpt-oss-20b',
    'pollinations/openai',
  ])

  vi.stubEnv('CLOUDFLARE_ACCOUNT_ID', 'acc')
  expect(usableHostedModels()).toContain('cloudflare/gemma-4-26b')
})

it('answers with any model in place of one that was removed or has no key', () => {
  expect(resolveHostedModel('pollinations/openai')).toBe('pollinations/openai')
  expect(resolveHostedModel('groq/gpt-oss-20b')).toBe('auto/free')
  expect(resolveHostedModel('gone/model')).toBe('auto/free')
})

it('goes on after a failed connection, but not after a stop', async () => {
  vi.stubEnv('OPENROUTER_API_KEY', 'key')
  for (const [name, asked] of [
    ['TypeError', 2],
    ['AbortError', 1],
  ] as const) {
    let count = 0
    vi.stubGlobal('fetch', async () => {
      count++
      throw Object.assign(new Error('fetch failed'), { name })
    })
    const { stream } = streamText({
      model: getHostedModel('auto/free'),
      maxRetries: 0,
      prompt: 'Q',
      onError: () => {},
    })
    for await (const _ of stream);
    expect(count).toBe(asked)
  }
})

it('asks one after another, each with its own key, address and form of earlier thinking', async () => {
  for (const name of names)
    vi.stubEnv(name, `key-of-${name}`)

  const { stream } = streamText({
    model: getHostedModel('auto/free'),
    maxRetries: 0,
    messages: [
      { role: 'user', content: 'Q' },
      {
        role: 'assistant',
        content: [
          { type: 'reasoning', text: 'hmm' },
          { type: 'text', text: 'A' },
        ],
      },
      { role: 'user', content: 'Q2' },
    ],
    onError: () => {},
  })
  for await (const _ of stream);

  const GROQ = 'https://api.groq.com/openai/v1/chat/completions'
  expect(calls.map(({ url, auth, body }) => [url, auth, body.model])).toEqual([
    ['https://openrouter.ai/api/v1/chat/completions', 'Bearer key-of-OPENROUTER_API_KEY', 'openrouter/free'],
    [GROQ, 'Bearer key-of-GROQ_API_KEY', 'openai/gpt-oss-120b'],
    ['https://api.cloudflare.com/client/v4/accounts/key-of-CLOUDFLARE_ACCOUNT_ID/ai/v1/chat/completions', 'Bearer key-of-CLOUDFLARE_AI_TOKEN', '@cf/google/gemma-4-26b-a4b-it'],
    [GROQ, 'Bearer key-of-GROQ_API_KEY', 'openai/gpt-oss-20b'],
    ['https://text.pollinations.ai/v1/chat/completions', null, 'openai'],
  ])
  // Groq refuses the field of the others.
  expect(calls[1]!.body.messages[1]).toMatchObject({ reasoning: 'hmm' })
  expect(calls[1]!.body.messages[1]).not.toHaveProperty('reasoning_content')
  expect(calls[2]!.body).toMatchObject({
    stream_options: { include_usage: true },
    max_tokens: 4096,
  })
  expect(calls[4]!.body).not.toHaveProperty('max_tokens')
})
