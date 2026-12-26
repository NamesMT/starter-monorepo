import type { AgentsSettings } from '@local/common/src/chat'
import type { PostChatStreamArgs } from '../app/utils/chat/chat'
import { describe, expect, it } from 'vitest'
import { adoptStoredTurn, agentProblem, buildChatStreamBody, chatErrorMessage, customMessageTransform, displayActiveAgent, isProviderUsable, isReplyCutShort, resolveAgent, restoreDraft, settledIds, withoutMissing } from '../app/utils/chat/chat'

it('a message from the server takes away the failure that its regenerated reply no longer has', () => {
  const shown = {
    error: { code: 'unknown' },
    cutOff: true,
  }
  Object.assign(shown, customMessageTransform({ _id: 'm' } as any))

  expect(shown).toEqual({ _id: 'm', id: 'm' })
  expect(shown.error ?? shown.cutOff).toBeUndefined()
})

describe('displayActiveAgent', () => {
  it('prefixes a hosted model with `H/` so the UI does not imply a BYOK provider', () => {
    expect(displayActiveAgent({ provider: 'hosted', model: 'auto/free' } as any, 'Unnamed')).toBe('H/auto/free')
  })

  it('shows provider and model for BYOK', () => {
    expect(displayActiveAgent({ provider: 'openai', model: 'gpt-4o' } as any, 'Unnamed')).toBe('openai/gpt-4o')
  })

  it('shows the name of a custom provider, or else its host, and never its id', () => {
    const agent = { provider: 'custom:abc', model: 'org/m' }
    const custom = { type: 'openai', baseURL: 'https://api.example.com:8443/v1' } as const

    expect(displayActiveAgent({
      ...agent,
      custom: { ...custom, name: ' Mine ' },
    }, 'Unnamed')).toBe('Mine/org/m')
    expect(displayActiveAgent({
      ...agent,
      custom: { ...custom, name: ' ' },
    }, 'Unnamed')).toBe('api.example.com:8443/org/m')
    expect(displayActiveAgent({
      ...agent,
      custom: { ...custom, baseURL: 'api.exa' },
    }, 'Unnamed')).toBe('Unnamed/org/m')
  })
})

describe('resolveAgent', () => {
  const settings = {
    selectedAgent: 'anthropic/claude',
    providers: {
      'anthropic': {
        enabled: true,
        models: {
          claude: { enabled: true },
        },
      },
      'openai': {
        enabled: true,
        models: {
          'gpt-4o': { enabled: true, temperature: 0.2 },
        },
      },
      'groq': { enabled: true, models: {} },
      'custom:abc': {
        enabled: true,
        models: {},
        custom: { type: 'openai', baseURL: 'https://api.example.com' },
      },
      'custom:gone': {
        enabled: true,
        needsKey: true,
        models: {},
        custom: { type: 'openai', baseURL: 'https://api.example.com' },
      },
    },
  } satisfies AgentsSettings
  const keys = {
    'anthropic': { apiKey: 'ANTHROPIC-KEY' },
    'openai': { apiKey: 'OPENAI-KEY' },
    'google': { sealedKey: 'SEALED' },
    'custom:gone': { apiKey: 'OLD-KEY', destination: 'openai https://before.example.com/v1' },
  }
  const hosted = {
    enabled: true,
    default: 'auto/free',
    models: {
      'auto/free': { enabled: true },
    },
  } as const

  it('uses the key and settings of the provider being called, not the selected one', () => {
    expect(resolveAgent({ provider: 'openai', model: 'gpt-4o' }, settings, hosted, keys)).toEqual({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'OPENAI-KEY',
      sealedKey: undefined,
      isKeyMissing: false,
      modelSettings: { enabled: true, temperature: 0.2 },
    })
  })

  it('has no key to send for the hosted provider or one the user never configured', () => {
    expect(resolveAgent({ provider: 'hosted', model: 'auto/free' }, settings, hosted, keys).apiKey).toBeUndefined()
    expect(resolveAgent({ provider: 'mistral', model: 'm' }, settings, hosted, keys).apiKey).toBeUndefined()
  })

  it('reports what is missing before the chat changes anything', () => {
    const problem = (provider: string, model: string) => agentProblem(resolveAgent({ provider, model }, settings, hosted, keys))

    expect(problem('openai', 'gpt-4o')).toBeUndefined()
    expect(problem('hosted', 'auto/free')).toBeUndefined()
    expect(problem('google', 'gemini')).toBeUndefined()
    expect(problem('openrouter', 'm')).toBe('missingApiKey')
    expect(problem('groq', 'llama')).toBe('missingApiKey')
    // Its key is optional, but another browser's provider is unknown here.
    expect(problem('custom:abc', 'm')).toBeUndefined()
    expect(problem('custom:other', 'm')).toBe('missingCustomProvider')
    // It had a key, for another address. Without one, the conversation must not go there.
    expect(problem('custom:gone', 'm')).toBe('missingApiKey')
    expect(resolveAgent({ provider: 'custom:gone', model: 'm' }, settings, hosted, keys).apiKey).toBeUndefined()
  })
})

describe('isProviderUsable', () => {
  const models = {
    m: { enabled: true },
  }

  it('needs a model, and a valid address when it has one', () => {
    expect(isProviderUsable({ enabled: false, models: {} })).toBe(false)
    expect(isProviderUsable({ enabled: false, models })).toBe(true)
    expect(isProviderUsable({
      enabled: false,
      models,
      custom: { type: 'openai', baseURL: 'example' },
    })).toBe(false)
    expect(isProviderUsable({
      enabled: false,
      models,
      custom: { type: 'openai', baseURL: 'https://example.com' },
    })).toBe(true)
  })
})

describe('withoutMissing', () => {
  const local = [
    { _id: 'u1' },
    { _id: 'gone' },
    { id: 'local-only' },
    { _id: 'sent-since' },
  ] as any[]
  const stored = [
    { _id: 'u1' },
    { _id: 'e1' },
  ] as any[]

  it('drops what was listed when the fetch began and storage no longer has', () => {
    expect(withoutMissing(local, stored, new Set(['u1', 'gone']))).toEqual([
      { _id: 'u1' },
      { id: 'local-only' },
      { _id: 'sent-since' },
    ])
  })
})

describe('settledIds', () => {
  it('leaves out live replies, which the server may hide, and what was never stored', () => {
    expect(settledIds([
      { _id: 'u1' },
      { _id: 'e1', isStreaming: true },
      { id: 'local-only' },
    ] as any[])).toEqual(new Set(['u1']))
  })
})

describe('adoptStoredTurn', () => {
  const stored = [
    { _id: 'u1', role: 'user' },
    { _id: 'u3', role: 'user' },
    { _id: 'a3', role: 'assistant', streamId: 's3' },
  ] as any[]

  it('binds a turn sent from here to its stored rows before the stream names them', () => {
    const local = [
      { _id: 'u1', role: 'user' },
      { id: 'x', role: 'user' },
      { id: 'y', role: 'assistant', streamId: 's3' },
    ] as any[]
    adoptStoredTurn(local, stored)
    expect(local.map(message => message._id)).toEqual(['u1', 'u3', 'a3'])
  })

  it('leaves other local messages alone', () => {
    const local = [
      { id: 'x', role: 'user' },
      { id: 'y', role: 'assistant', streamId: 'other' },
    ] as any[]
    adoptStoredTurn(local, stored)
    expect(local.map(message => message._id)).toEqual([undefined, undefined])
  })
})

describe('chatErrorMessage', () => {
  it('reads the server\'s message, or shows an unexpected body as is', () => {
    expect(chatErrorMessage('{"message":"try again"}')).toBe('try again')
    expect(chatErrorMessage('<html>')).toBe('<html>')
  })

  it('names the field of a validation refusal', () => {
    const issues = [
      {
        code: 'too_big',
        path: ['content'],
        message: 'Too big: expected string to have <=32000 characters',
      },
    ]

    expect(chatErrorMessage(JSON.stringify({
      success: false,
      error: {
        name: 'ZodError',
        message: JSON.stringify(issues),
      },
    })))
      .toBe('content: Too big: expected string to have <=32000 characters')
  })
})

describe('restoreDraft', () => {
  it('puts a refused message back without losing what was typed since', () => {
    expect(restoreDraft('refused', '')).toBe('refused')
    expect(restoreDraft('refused', 'typed since')).toBe('refused\ntyped since')
    expect(restoreDraft('', 'typed since')).toBe('typed since')
  })
})

it('knows a reply that was stopped, failed or was cut off', () => {
  expect(isReplyCutShort({ stoppedStreamId: 'stream-1' })).toBe(true)
  expect(isReplyCutShort({
    error: { code: 'unknown' },
  })).toBe(true)
  expect(isReplyCutShort({ cutOff: true })).toBe(true)
  expect(isReplyCutShort({})).toBe(false)
})

describe('buildChatStreamBody', () => {
  const base: PostChatStreamArgs = {
    threadId: 'thread_1' as PostChatStreamArgs['threadId'],
    provider: 'hosted',
    model: 'auto/free',
    content: 'hello',
  }
  /** What the server gets. */
  const send = (args: PostChatStreamArgs, lockerKey?: string) =>
    JSON.parse(JSON.stringify(buildChatStreamBody(args, { nickname: 'Ann', lockerKey })))

  it('posts the turn with the caller-supplied attribution, and nothing that is not set', () => {
    expect(send(base, 'locker_abc')).toEqual({
      ...base,
      lockerKey: 'locker_abc',
      context: { from: 'Ann' },
    })
    expect(send(base)).not.toHaveProperty('lockerKey')
  })

  it('sends the generation settings of the model, without those for this browser', () => {
    const body = send({
      ...base,
      modelSettings: {
        enabled: true,
        attachments: ['image/*'],
        temperature: 0.5,
        maxOutputTokens: 100,
      },
    })

    expect(body.modelOptions).toEqual({ temperature: 0.5, maxOutputTokens: 100 })
    expect(body).not.toHaveProperty('modelSettings')
  })

  it('sends a custom provider\'s address as typed, without its name', () => {
    const body = send({
      ...base,
      provider: 'custom:abc',
      custom: { type: 'openai', baseURL: ' https://api.example.com/chat/completions', name: 'Mine' },
    })

    expect(body.custom).toEqual({ type: 'openai', baseURL: ' https://api.example.com/chat/completions' })
  })
})
