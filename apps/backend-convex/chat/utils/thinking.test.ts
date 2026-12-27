import type { LanguageModelV4 } from '@ai-sdk/provider'
import type { ThinkingLevel } from '@local/common/src/chat'
import { THINKING_LEVELS } from '@local/common/src/chat'
import { streamText } from 'ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { getAgentModel } from './agent'
import { thinkingSettings } from './thinking'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

/** The bodies that calls to these models send, as every provider names its setting in another way. */
async function sentBodies(provider: string, model: string, level: ThinkingLevel | undefined, { type = 'openai', status = 500 }: { type?: 'openai' | 'anthropic', status?: number } = {}) {
  const bodies: any[] = []
  vi.stubGlobal('fetch', async (_url: unknown, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string))
    return new Response('{}', { status })
  })
  const result = streamText({
    model: getAgentModel({
      provider,
      model,
      apiKey: 'key',
      custom: { type, baseURL: 'https://api.example.com' },
    }) as LanguageModelV4,
    prompt: 'Hello',
    maxRetries: 0,
    ...thinkingSettings(provider, level),
    onError: () => {},
  })
  await result.consumeStream()
  return bodies
}

describe('what a thinking level sends', () => {
  it.each([
    [
      'openai',
      'gpt-5',
      {
        reasoning: { effort: 'high' },
      },
    ],
    [
      'openrouter',
      'some/model',
      {
        reasoning: { effort: 'high' },
      },
    ],
    [
      'groq',
      'openai/gpt-oss-120b',
      { reasoning_effort: 'high' },
    ],
    [
      'google',
      'gemini-2.5-flash',
      {
        generationConfig: {
          thinkingConfig: {
            includeThoughts: true,
            thinkingBudget: expect.any(Number),
          },
        },
      },
    ],
    [
      'anthropic',
      'claude-sonnet-4-20250514',
      {
        thinking: {
          type: 'enabled',
          budget_tokens: expect.any(Number),
        },
      },
    ],
    [
      'custom:a',
      'some-model',
      { reasoning_effort: 'high' },
    ],
  ])('to %s', async (provider, model, expected) => {
    expect(await sentBodies(provider, model, 'high')).toMatchObject([expected])
  })

  it('to a custom provider like Anthropic', async () => {
    const [body] = await sentBodies('custom:a', 'claude-sonnet-4-20250514', 'low', { type: 'anthropic' })
    expect(body.thinking).toMatchObject({ type: 'enabled' })
  })

  it('to OpenAI without asking for its thoughts, which it refuses to many', async () => {
    const [body] = await sentBodies('openai', 'gpt-5', 'low')
    expect(body.reasoning).toEqual({ effort: 'low' })
  })

  it('to the next hosted model nothing, also when the first one refuses the level', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'key')
    expect((await sentBodies('hosted', 'auto/free', 'off', { status: 400 })).length).toBeGreaterThan(1)
  })

  it('only to the hosted models that take one', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'key')
    vi.stubEnv('GROQ_API_KEY', 'key')
    const [openRouter, groq, groqSmall, ...others] = await sentBodies('hosted', 'auto/free', 'low')

    expect(openRouter).toMatchObject({
      reasoning: { effort: 'low' },
    })
    expect([groq.reasoning_effort, groqSmall.reasoning_effort]).toEqual(['low', 'low'])
    expect(others.length).toBeGreaterThan(0)
    expect(JSON.stringify(others)).not.toMatch(/reasoning|thinking/)
  })

  it.each([
    ['openai', 'gpt-5'],
    ['openrouter', 'some/model'],
    ['google', 'gemini-2.5-flash'],
    ['anthropic', 'claude-sonnet-4-20250514'],
    ['custom:a', 'some-model'],
  ])('nothing to %s without one', async (provider, model) => {
    expect(JSON.stringify(await sentBodies(provider, model, undefined))).not.toMatch(/reasoning|thinking/)
  })
})

it('gives every level a setting', () => {
  expect(THINKING_LEVELS.map(level => thinkingSettings('openai', level).reasoning)).toEqual([
    'none',
    'low',
    'medium',
    'high',
  ])
})
