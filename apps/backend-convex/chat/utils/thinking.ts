import type { SharedV4ProviderOptions } from '@ai-sdk/provider'
import type { ThinkingLevel } from '@local/common/src/chat'

interface ThinkingSettings {
  /** The setting that the AI SDK translates for each provider. */
  reasoning?: 'none' | 'low' | 'medium' | 'high'
  providerOptions?: SharedV4ProviderOptions
}

/** How to ask a provider to think this much. Without a level nothing is sent, so the provider decides. */
export function thinkingSettings(provider: string, level: ThinkingLevel | undefined): ThinkingSettings {
  if (!level)
    return {}

  const reasoning = level === 'off'
    ? 'none'
    : level

  // OpenRouter's package ignores `reasoning`. Of the hosted models only OpenRouter's and Groq's take a level,
  // and the others of the chain must not get one: they could refuse it.
  if (provider === 'openrouter' || provider === 'hosted') {
    return {
      providerOptions: {
        openrouter: {
          reasoning: { effort: reasoning },
        },
        // Its hosted models cannot do without.
        ...(provider === 'hosted' && {
          groq: {
            reasoningEffort: level === 'off'
              ? 'low'
              : level,
          },
        }),
      },
    }
  }

  // OpenAI only tells its thoughts to verified organizations, and refuses the others who ask.
  if (provider === 'openai') {
    return {
      reasoning,
      providerOptions: {
        openai: { reasoningSummary: null },
      },
    }
  }

  return {
    reasoning,
    // Google only tells its thoughts when asked to.
    ...(provider === 'google' && level !== 'off' && {
      providerOptions: {
        google: {
          thinkingConfig: { includeThoughts: true },
        },
      },
    }),
  }
}
