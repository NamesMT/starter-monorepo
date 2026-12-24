import type { PostChatStreamArgs } from '../app/utils/chat/chat'
import { describe, expect, it } from 'vitest'
import { adoptStoredTurn, buildChatStreamForm, chatErrorMessage, displayActiveAgent, isMissingApiKey, resolveAgent, restoreDraft, settledIds, withoutMissing } from '../app/utils/chat/chat'

/**
 * These run in happy-dom, which provides `FormData`. They cover the parts of a chat turn that
 * a browser and a Nuxt instance are not needed to reason about: what the server receives.
 */

function field(form: FormData, key: string) {
  return form.get(key)
}

describe('displayActiveAgent', () => {
  it('prefixes a hosted model with `H/` so the UI does not imply a BYOK provider', () => {
    expect(displayActiveAgent({ provider: 'hosted', model: 'auto/free' } as any)).toBe('H/auto/free')
  })

  it('shows provider and model for BYOK', () => {
    expect(displayActiveAgent({ provider: 'openai', model: 'gpt-4o' } as any)).toBe('openai/gpt-4o')
  })
})

describe('resolveAgent', () => {
  const settings = {
    selectedAgent: 'anthropic/claude',
    providers: {
      anthropic: {
        enabled: true,
        apiKey: 'ANTHROPIC-KEY',
        models: {
          claude: { enabled: true },
        },
      },
      openai: {
        enabled: true,
        apiKey: 'OPENAI-KEY',
        models: {
          'gpt-4o': { enabled: true, temperature: 0.2 },
        },
      },
      groq: { enabled: true, apiKey: ' ', models: {} },
    },
  }
  const hosted = {
    enabled: true,
    default: 'auto/free',
    models: {
      'auto/free': { enabled: true },
    },
  } as const

  it('uses the key and settings of the provider being called, not the selected one', () => {
    expect(resolveAgent({ provider: 'openai', model: 'gpt-4o' }, settings, hosted)).toEqual({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'OPENAI-KEY',
      modelSettings: { enabled: true, temperature: 0.2 },
    })
  })

  it('has no key to send for the hosted provider or one the user never configured', () => {
    expect(resolveAgent({ provider: 'hosted', model: 'auto/free' }, settings, hosted).apiKey).toBeUndefined()
    expect(resolveAgent({ provider: 'google', model: 'gemini' }, settings, hosted).apiKey).toBeUndefined()
  })

  it('reports a missing key before the chat changes anything', () => {
    const missing = (provider: string, model: string) => isMissingApiKey(resolveAgent({ provider, model }, settings, hosted))

    expect(missing('openai', 'gpt-4o')).toBe(false)
    expect(missing('hosted', 'auto/free')).toBe(false)
    expect(missing('google', 'gemini')).toBe(true)
    expect(missing('groq', 'llama')).toBe(true)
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

describe('buildChatStreamForm', () => {
  const base: PostChatStreamArgs = {
    threadId: 'thread_1' as PostChatStreamArgs['threadId'],
    provider: 'hosted',
    model: 'auto/free',
    content: 'hello',
  }

  it('posts the turn with the caller-supplied attribution', () => {
    const form = buildChatStreamForm(base, { nickname: 'Ann', lockerKey: 'locker_abc' })

    expect(field(form, 'threadId')).toBe('thread_1')
    expect(field(form, 'provider')).toBe('hosted')
    expect(field(form, 'model')).toBe('auto/free')
    expect(field(form, 'content')).toBe('hello')
    expect(field(form, 'context')).toBe(JSON.stringify({ from: 'Ann' }))
    expect(field(form, 'lockerKey')).toBe('locker_abc')
  })

  it('sends an empty key rather than omitting it, which the server reads as "no key"', () => {
    const form = buildChatStreamForm(base, { nickname: 'Ann' })

    expect(field(form, 'lockerKey')).toBe('')
  })

  it('omits fields that were not provided instead of posting "undefined"', () => {
    const form = buildChatStreamForm(base, { nickname: 'Ann' })

    expect(field(form, 'apiKey')).toBeNull()
    expect(field(form, 'streamId')).toBeNull()
    expect(field(form, 'attachments')).toBeNull()
    expect(field(form, 'modelOptions')).toBeNull()
  })

  it('serialises model settings and personal context as JSON', () => {
    const form = buildChatStreamForm({
      ...base,
      modelSettings: { enabled: true, temperature: 0.5, maxOutputTokens: 100 },
      personalContext: { aboutYou: 'a dev' },
    }, { nickname: 'Ann' })

    expect(JSON.parse(field(form, 'modelOptions') as string)).toEqual({
      temperature: 0.5,
      topP: undefined,
      maxOutputTokens: 100,
      traits: undefined,
      tools: undefined,
    })
    expect(JSON.parse(field(form, 'personalContext') as string)).toEqual({ aboutYou: 'a dev' })
  })

  it('does not leak a spread AgentObject\'s modelSettings into a text field', () => {
    // Callers spread `activeAgent` in, which carries `modelSettings`; stringifying it would
    // post "[object Object]" where the server expects a plain field.
    const form = buildChatStreamForm({
      ...base,
      modelSettings: { enabled: true },
    } as PostChatStreamArgs, { nickname: 'Ann' })

    for (const key of [
      'threadId',
      'provider',
      'model',
      'content',
    ]) {
      expect(field(form, key)).not.toContain('[object Object]')
    }
  })
})
