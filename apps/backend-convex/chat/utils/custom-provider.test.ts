import type { AgentObject } from '@local/common/src/chat'
import { streamText } from 'ai'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAgentModel, withProviderErrorInStream } from './agent'
import { resolveProviderBaseUrl } from './custom-provider'
import { toReplyError } from './reply-error'

const OPERATOR_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY']

/** Requests that left, with everything they carried. */
let outbound: { url: string, headers: Record<string, string>, init: RequestInit }[]
let respond: () => Response | Promise<Response>

beforeEach(() => {
  for (const name of OPERATOR_KEYS)
    vi.stubEnv(name, 'operator-key')
  vi.stubEnv('CHAT_CUSTOM_PROVIDERS', undefined)
  vi.stubEnv('CHAT_PRIVATE_PROVIDER_ORIGINS', undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  outbound = []
  respond = () => new Response('', { status: 500 })
  vi.stubGlobal('fetch', async (url: any, init: any) => {
    outbound.push({
      url: String(url),
      headers: Object.fromEntries(new Headers(init.headers)),
      init,
    })
    return await respond()
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** What the user reads when `agent` answers. */
async function ask(agent: Partial<AgentObject>, abortSignal?: AbortSignal) {
  const model = getAgentModel({ provider: 'custom:x', model: 'm', ...agent })
  let problem: string | undefined
  const { text } = streamText({
    model: withProviderErrorInStream(model),
    maxRetries: 0,
    prompt: 'hi',
    abortSignal,
    onError: ({ error }) => { problem = toReplyError(error).detail },
  })
  return await text || problem
}

const openai = { type: 'openai', baseURL: 'https://api.x.com' } as const
const anthropic = { type: 'anthropic', baseURL: 'https://api.x.com' } as const

describe('the address of a custom provider', () => {
  const resolve = (baseURL: string) => resolveProviderBaseUrl({ type: 'openai', baseURL })

  it('must be a public https host name', () => {
    expect(resolve('https://api.x.com')).toBe('https://api.x.com/v1')

    for (const host of [
      '127.0.0.1',
      '2130706433',
      '0x7f.1',
      '0177.0.0.1',
      '１２７.0.0.1',
      '8.8.8.8',
      '169.254.169.254',
      '[::1]',
      '[::ffff:127.0.0.1]',
      'localhost',
      'localhost.',
      'api.localhost',
      'redis',
      'metadata.google.internal',
      'METADATA.GOOGLE.INTERNAL',
      'printer.local.',
      'nas.home.arpa',
    ])
      expect(() => resolve(`https://${host}/v1`), host).toThrow(/public host name/)

    expect(() => resolve('http://api.x.com')).toThrow(/https/)
    expect(() => resolve('https://user:pass@api.x.com')).toThrow(/not valid/)
  })

  it('can be private when the operator listed exactly that origin', () => {
    vi.stubEnv('CHAT_PRIVATE_PROVIDER_ORIGINS', 'http://127.0.0.1:11434/, http://ollama:11434')

    expect(resolve('http://127.0.0.1:11434')).toBe('http://127.0.0.1:11434/v1')
    expect(resolve('http://ollama:11434/v1')).toBe('http://ollama:11434/v1')
    for (const other of ['http://127.0.0.1:6379', 'https://127.0.0.1:11434', 'http://127.0.0.1'])
      expect(() => resolve(other), other).toThrow()
  })

  it('is never used when custom providers are off, however that is written', () => {
    for (const value of ['off', 'false', 'On']) {
      vi.stubEnv('CHAT_CUSTOM_PROVIDERS', value)
      expect(() => resolve('https://api.x.com'), value).toThrow(/turned off/)
    }
  })

  it('is required, and only for a custom provider', async () => {
    expect(() => getAgentModel({ provider: 'custom:x', model: 'm' })).toThrow(/no base URL/)

    await ask({ provider: 'openai', apiKey: 'user-key', custom: openai })
    expect(outbound[0]!.url).toContain('https://api.openai.com/')
  })
})

describe.each([
  [
    'openai',
    openai,
    'https://api.x.com/v1/chat/completions',
    'authorization',
    'Bearer user-key',
  ],
  [
    'anthropic',
    anthropic,
    'https://api.x.com/v1/messages',
    'x-api-key',
    'user-key',
  ],
] as const)('a custom provider of type %s', (_type, custom, url, header, value) => {
  it('gets the user\'s key, and never the deployment\'s', async () => {
    await ask({ custom, apiKey: ' user-key ' })
    await ask({ custom, apiKey: ' ' })
    await ask({ custom })

    expect(outbound.map(request => request.url)).toEqual([url, url, url])
    expect(outbound[0]!.headers[header]).toBe(value)
    expect(outbound[1]!.headers[header] ?? '').toBe('')
    expect(JSON.stringify(outbound)).not.toContain('operator-key')
  })

  it('cannot redirect the request', async () => {
    respond = () => new Response(null, {
      status: 307,
      headers: { location: 'http://169.254.169.254/' },
    })

    expect(await ask({ custom })).toContain('redirect')
    expect(outbound).toHaveLength(1)
    expect(outbound[0]!.init.redirect).toBe('manual')
  })

  it('is said to be unreachable, without the details of the network', async () => {
    respond = () => { throw new TypeError('connect ECONNREFUSED 10.0.0.1:443') }

    const text = await ask({ custom })
    expect(text).toContain('could not be reached')
    expect(text).not.toContain('10.0.0.1')
  })

  it('has its own message shown for a refusal, and the status when there is none', async () => {
    respond = () => Response.json({
      type: 'error',
      error: { type: 'x', message: 'No credit left' },
    }, { status: 402 })
    expect(await ask({ custom })).toContain('No credit left')

    respond = () => new Response('<html>secret</html>', { status: 502 })
    const text = await ask({ custom })
    expect(text).toContain('status 502')
    expect(text).not.toContain('secret')
  })
})
