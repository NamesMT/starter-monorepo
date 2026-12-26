import type { AgentObject } from '@local/common/src/chat'
import { generateText, streamText } from 'ai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalizePossibleSDKError } from '../../utils/error'
import { getAgentModel, getHostedModel, withProviderErrorInStream } from './agent'
import { withCleanErrors } from './provider-call'
import { toReplyError } from './reply-error'

const KEY = 'sk-user-0123456789'
const PROVIDERS: Partial<AgentObject>[] = [
  { provider: 'openai' },
  { provider: 'anthropic' },
  { provider: 'google' },
  { provider: 'groq' },
  { provider: 'openrouter' },
  {
    provider: 'custom:x',
    custom: { type: 'openai', baseURL: 'https://api.x.com' },
  },
  {
    provider: 'custom:x',
    custom: { type: 'anthropic', baseURL: 'https://api.x.com' },
  },
]

let requests: { url: string, headers: Headers }[]
let respond: (url: string) => Response
let logged: unknown[]

beforeEach(() => {
  requests = []
  logged = []
  for (const level of ['error', 'warn'] as const)
    vi.spyOn(console, level).mockImplementation((...args) => { logged.push(...args) })
  vi.stubGlobal('fetch', async (url: any, init: any) => {
    requests.push({
      url: String(url),
      headers: new Headers(init.headers),
    })
    expect(init.redirect).toBe('manual')
    return respond(String(url))
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Everything an error shows, also in the logs. */
function shown(value: any): string {
  return value instanceof Error
    ? [
        value.stack,
        ...Object.getOwnPropertyNames(value).map(name => shown((value as any)[name])),
      ].join()
    : JSON.stringify(value) ?? ''
}

async function ask(agent: Partial<AgentObject>) {
  const seen: unknown[] = []
  const { stream } = streamText({
    model: withProviderErrorInStream(getAgentModel({
      provider: 'openai',
      model: 'm',
      apiKey: KEY,
      ...agent,
    })),
    maxRetries: 0,
    instructions: 'PRIVATE INSTRUCTIONS',
    prompt: 'hi',
    onError: ({ error }) => { seen.push(error, normalizePossibleSDKError(error), toReplyError(error)) },
  })
  for await (const part of stream) {
    if (part.type === 'text-delta')
      seen.push(part.text)
  }
  return [
    ...seen,
    ...logged,
  ].map(shown).join()
}

it.each(PROVIDERS)('shows no key that $provider quotes when it refuses', async (agent) => {
  respond = () => Response.json({
    type: 'error',
    error: { type: 'x', message: `Bad key ${KEY} given` },
  }, { status: 401 })

  const text = await ask(agent)
  expect(text).toContain('Bad key [key removed] given')
  expect(text).not.toContain(KEY)
  expect(text).not.toContain('PRIVATE INSTRUCTIONS')
})

it.each(PROVIDERS)('shows no key that $provider quotes while it answers', async (agent) => {
  respond = () => new Response([
    `data: ${JSON.stringify({
      type: 'error',
      error: { type: 'x', message: `Bad key ${KEY} given`, code: 401 },
    })}\n\n`,
    `data: not JSON ${KEY}\n\n`,
  ].join(''), {
    headers: { 'content-type': 'text/event-stream' },
  })

  const text = await ask(agent)
  expect(text).toContain('[key removed]')
  expect(text).not.toContain(KEY)
})

it.each(PROVIDERS)('does not follow a redirect of $provider', async (agent) => {
  respond = () => new Response(null, {
    status: 307,
    headers: { location: 'https://elsewhere.test/' },
  })

  expect(await ask(agent)).toContain('redirect')
  expect(requests).toHaveLength(1)
})

it('sends a Google key only to a model\'s own address', async () => {
  respond = () => new Response('', { status: 500 })
  for (const model of ['gemini-2.5-flash', 'models/gemini-2.5-flash', 'tunedModels/mine-1'])
    await ask({ provider: 'google', model })
  expect(requests.map(({ url }) => new URL(url).pathname)).toEqual([
    '/v1beta/models/gemini-2.5-flash:streamGenerateContent',
    '/v1beta/models/gemini-2.5-flash:streamGenerateContent',
    '/v1beta/tunedModels/mine-1:streamGenerateContent',
  ])

  for (const model of [
    '../v1beta/cachedContents?x=',
    'models/../files',
    '..',
    'files/x',
    'a%2f',
    'a#',
    '',
  ])
    expect(() => getAgentModel({ provider: 'google', model, apiKey: KEY }), model).toThrow()
})

it.each([
  [
    'refuses the key',
    () => Response.json({
      error: { message: 'User not found.', code: 401 },
    }, { status: 401 }),
  ],
  [
    'redirects',
    () => new Response(null, {
      status: 307,
      headers: { location: 'https://elsewhere.test/' },
    }),
  ],
])('goes on to the next hosted model when the first %s', async (_, refuse) => {
  vi.stubEnv('OPENROUTER_API_KEY', KEY)
  respond = url => url.includes('openrouter.ai')
    ? refuse()
    : Response.json({
        id: 'x',
        created: 0,
        model: 'm',
        choices: [
          {
            index: 0,
            finish_reason: 'stop',
            message: { role: 'assistant', content: 'Hello' },
          },
        ],
      })

  expect((await generateText({
    model: getHostedModel('auto/free'),
    prompt: 'hi',
    maxRetries: 0,
  })).text).toBe('Hello')
  expect(requests.length).toBeGreaterThan(1)
})

describe('a key that its provider writes differently', () => {
  it.each([
    [
      'fakeAB/cd+ef/0123456789==',
      (json: string) => json.replaceAll('/', '\\/'),
    ],
    [
      'fakeABcdef0123456789==',
      (json: string) => json.replaceAll('=', '\\u003d'),
    ],
    [
      'fake"key\\0123456789',
      (json: string) => json,
    ],
  ])('is removed: %s', async (apiKey, escape) => {
    const body = escape(JSON.stringify({
      error: { type: 'x', message: `Bad key ${apiKey} given` },
    }))
    for (const agent of PROVIDERS) {
      logged = []
      respond = () => new Response(body, { status: 401 })
      expect(await ask({ ...agent, apiKey }), agent.provider).toContain('Bad key [key removed] given')

      respond = () => new Response(`data: ${body}\n\ndata: broken ${body}\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      })
      const text = await ask({ ...agent, apiKey })
      // Anthropic's SDK does not quote an error of another shape at all.
      expect(text, agent.provider).toMatch(/\[key removed\]|Expected a normalized Anthropic/)
      for (const spelling of [
        apiKey,
        escape(JSON.stringify(apiKey).slice(1, -1)),
      ])
        expect(text, agent.provider).not.toContain(spelling)
    }
  })

  it('leaves the rest of an error readable when it equals a number in it', async () => {
    respond = () => new Response('data: {"error":{"type":"x","message":"Bad thing","code":12345678}}\n\n', {
      headers: { 'content-type': 'text/event-stream' },
    })
    expect(await ask({ ...PROVIDERS[5], apiKey: '12345678' })).toContain('Bad thing')
  })
})

describe('what an error and a stream keep', () => {
  function fakeModel(stream: ReadableStream) {
    return withCleanErrors({
      doStream: async () => ({ stream }),
    } as any, KEY)
  }

  it('is whether and when to try again', async () => {
    let calls = 0
    respond = () => ++calls === 1
      ? Response.json({
          error: { message: 'slow down' },
        }, {
          status: 429,
          headers: { 'retry-after-ms': '1' },
        })
      : Response.json({
          id: 'x',
          created: 0,
          model: 'm',
          choices: [
            {
              index: 0,
              finish_reason: 'stop',
              message: { role: 'assistant', content: 'Hello' },
            },
          ],
        })
    const start = Date.now()
    const { text } = await generateText({
      model: getAgentModel({ ...PROVIDERS[5], model: 'm', apiKey: KEY } as AgentObject),
      prompt: 'hi',
    })
    expect(text).toBe('Hello')
    expect(Date.now() - start).toBeLessThan(1000)
  })

  it('is the way to stop it', async () => {
    const cancel = vi.fn()
    const { stream } = await fakeModel(new ReadableStream({ cancel })).doStream({} as any)
    await stream.cancel('stopped')
    expect(cancel).toHaveBeenCalledWith('stopped')
  })

  it('is its failure, without the key', async () => {
    const failing = (error: Error) => new ReadableStream({
      start: controller => controller.error(error),
    })
    const read = async (error: Error) => (await fakeModel(failing(error)).doStream({} as any)).stream.getReader().read()
    await expect(read(new Error(`broke with ${KEY}`))).rejects.toThrow('broke with [key removed]')

    const abort = new DOMException('stopped', 'AbortError')
    await expect(read(abort)).rejects.toBe(abort)
  })
})
