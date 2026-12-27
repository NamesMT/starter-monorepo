import type { LanguageModelV4 } from '@ai-sdk/provider'
import type { AgentObject, HostedFreeModel } from '@local/common/src/chat'
import type { LanguageModel } from 'ai'
import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogle } from '@ai-sdk/google'
import { createGroq } from '@ai-sdk/groq'
import { createOpenAI } from '@ai-sdk/openai'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { getHostedFreeModel, HOSTED_AUTO_MODEL, HOSTED_FREE_CHAIN, HOSTED_MODELS, isCustomProviderId } from '@local/common/src/chat'
import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { createFallback } from 'ai-fallback'
import { ConvexError } from 'convex/values'
import { getErrorMessage } from '../../utils/error'
import { getCustomModel } from './custom-provider'
import { hostedEndpoint } from './hosted'
import { providerFetch, withCleanErrors } from './provider-call'

/** Resolves a hosted chain entry to a live language model. One without its key is skipped, so the others still answer. */
function buildHostedModel(entry: HostedFreeModel): LanguageModelV4 | undefined {
  const endpoint = hostedEndpoint(entry)
  if (!endpoint)
    return undefined

  const { apiKey, baseURL } = endpoint
  return withCleanErrors(createHostedModel(entry, { apiKey, baseURL, fetch: providerFetch }), apiKey)
}

function createHostedModel({ id, modelId }: HostedFreeModel, settings: { apiKey?: string, baseURL: string, fetch: typeof fetch }): LanguageModelV4 {
  // These two have ways of their own to tell and take back a model's thinking.
  if (id.startsWith('openrouter/'))
    return createOpenRouter(settings)(modelId)
  if (id.startsWith('groq/'))
    return createGroq(settings)(modelId)

  return createOpenAICompatible({
    ...settings,
    name: id,
    // Some only count tokens when asked to. Custom providers are not asked, as a strict one could refuse it.
    includeUsage: true,
    // Cloudflare otherwise ends some models' replies after 256.
    transformRequestBody: body => id.startsWith('cloudflare/')
      ? { ...body, max_tokens: body.max_tokens ?? 4096 }
      : body,
  })(modelId)
}

/**
 * The hosted free chain with automatic failover.
 *
 * Extra free capacity comes from other providers rather than more OpenRouter `:free` models:
 * OpenRouter's free budget is account-wide (50/day), so additional models there add no quota.
 * `retryAfterOutput` is off because a stream that already emitted text cannot be retried
 * without the client seeing two partial answers.
 */
export function getHostedModel(model: string): LanguageModel {
  const entries = model === HOSTED_AUTO_MODEL
    ? HOSTED_FREE_CHAIN
    : [
        getHostedFreeModel(model),
      ].filter((entry): entry is HostedFreeModel => !!entry)

  const models = entries
    .map(buildHostedModel)
    .filter((built): built is LanguageModelV4 => built !== undefined)

  if (!models.length)
    throw new Error(`No usable hosted model for "${model}"`)

  if (models.length === 1)
    return models[0]!

  return createFallback({
    models,
    retryAfterOutput: false,
    // Whatever it is, as nobody saw anything of this model yet and the next one may do. Not after a stop.
    shouldRetryThisError: error => error?.name !== 'AbortError',
    onError: (error, modelId) => {
      console.warn(`[chat] hosted model "${modelId}" failed, trying the next in the chain:`, getErrorMessage(error))
    },
  }) as unknown as LanguageModel
}

export function getAgentModel({ provider, model, apiKey, custom }: AgentObject): LanguageModel {
  if (provider === 'hosted') {
    if (!HOSTED_MODELS[model])
      throw new Error(`Invalid model for hosted provider`)

    return getHostedModel(model)
  }

  if (isCustomProviderId(provider))
    return withCleanErrors(getCustomModel({ model, apiKey, custom }), apiKey)

  // A BYOK provider must bring its own key. Each provider factory falls back to its own
  // `process.env[<PROVIDER>_API_KEY]` when `apiKey` is undefined, so letting an absent key
  // through spends the deployment's keys on a caller's request.
  if (!apiKey?.trim())
    throw new Error(`Provider "${provider}" requires an apiKey`)

  return withCleanErrors(getBuiltInModel(provider, model, { apiKey, fetch: providerFetch }), apiKey)
}

function getBuiltInModel(provider: string, model: string, settings: { apiKey: string, fetch: typeof fetch }): LanguageModelV4 {
  switch (provider) {
    case 'openrouter':
      return createOpenRouter(settings)(model)
    case 'openai':
      return createOpenAI(settings)(model)
    case 'google':
      // Google's model is a part of the URL, and another path would do something else with the key.
      if (!/^(?:(?:models|tunedModels)\/)?\w[\w.-]*$/.test(model))
        throw new ConvexError({ status: 400, msg: 'This is not a Google model id' })
      return createGoogle(settings)(model)
    case 'anthropic':
      return createAnthropic(settings)(model)
    case 'groq':
      return createGroq(settings)(model)
    default:
      throw new Error(`Unknown provider: ${provider}`)
  }
}

/**
 * The files a hosted model takes, from the same map the client uses. For the other providers only
 * the user can know, so the client sends its own list.
 */
export function getHostedAttachmentAccept(model: string): readonly string[] {
  return HOSTED_MODELS[model]?.attachments ?? []
}

/**
 * Wraps a language model so a provider failure that happens before any output is
 * produced becomes a part of its stream instead of a thrown error.
 *
 * AI SDK v7 reacts to a stream without a finished step by rejecting its internal result promises
 * with `NoOutputGeneratedError`. Convex treats that rejection as fatal and tears down
 * the HTTP action mid-response, so the client only received the `start` chunk and the
 * message stayed empty. An `error` part and a `finish` keep the stream well-formed, let
 * it finish normally, and still surface the error to the user.
 *
 * Only the model call itself is wrapped: errors raised *after* the provider starts
 * streaming already are such parts.
 */
export function withProviderErrorInStream(model: LanguageModel): LanguageModel {
  return overrideStream(model, async (doStream) => {
    try {
      return await doStream()
    }
    catch (error) {
      return {
        stream: streamOf([
          { type: 'stream-start', warnings: [] },
          { type: 'error', error },
          finishPart('error'),
        ]),
      }
    }
  })
}

/** The model with its `doStream` replaced by `override`, which gets the original call. */
export function overrideStream(model: LanguageModel, override: (doStream: () => Promise<any>) => Promise<any>): LanguageModel {
  if (typeof model === 'string')
    return model

  const base = model as any
  const wrapped = Object.create(
    Object.getPrototypeOf(base),
    Object.getOwnPropertyDescriptors(base),
  )
  wrapped.doStream = (options: unknown) => override(async () => await base.doStream(options))
  return wrapped
}

/** The end of a language model's stream. */
export function finishPart(finishReason: 'error' | 'length') {
  return {
    type: 'finish',
    finishReason: { unified: finishReason, raw: undefined },
    usage: {
      inputTokens: {
        total: undefined,
        noCache: undefined,
        cacheRead: undefined,
        cacheWrite: undefined,
      },
      outputTokens: { total: undefined, text: undefined, reasoning: undefined },
    },
  }
}

export function streamOf(parts: unknown[]) {
  return new ReadableStream({
    start(controller) {
      parts.forEach(part => controller.enqueue(part))
      controller.close()
    },
  })
}
