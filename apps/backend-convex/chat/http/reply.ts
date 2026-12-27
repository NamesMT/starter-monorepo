import type { ChatPart, ChatReplyError, ChatStreamMetadata, ChatTokenUsage } from '@local/common/src/chat'
import type { LanguageModel, LanguageModelUsage, ModelMessage, UIMessageChunk } from 'ai'
import type { Id } from '../../convex/_generated/dataModel'
import type { ActionCtx } from '../../convex/_generated/server'
import type { ChatRequest } from './request'
import { appendReasoningPart, appendTextPart, isCustomProviderId, upsertToolPart } from '@local/common/src/chat'
import { createUIMessageStreamResponse, stepCountIs, streamText, toUIMessageStream } from 'ai'
import { throttle } from 'kontroll'
import { internal } from '../../convex/_generated/api'
import { getErrorMessage } from '../../utils/error'
import { withProviderErrorInStream } from '../utils/agent'
import { cachingCallProviderOptions, cachingStrategyFor, withAnthropicCacheBreakpoints } from '../utils/caching'
import { buildSystemPrompt } from '../utils/message'
import { toReplyError } from '../utils/reply-error'
import { withReplyLimit } from '../utils/reply-limit'
import { thinkingSettings } from '../utils/thinking'
import { chatTools } from '../utils/tools'

/** Maximum tool-calling steps per response (issue #42). */
const MAX_TOOL_STEPS = 5

/** Deep copy of plain JSON data; the Convex isolate does not guarantee `structuredClone`. */
function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}

/** What the provider counted. Some send nothing, or only zeros. */
export function toTokenUsage({ inputTokens, outputTokens, inputTokenDetails, outputTokenDetails }: LanguageModelUsage): ChatTokenUsage | undefined {
  if (!inputTokens || !outputTokens)
    return undefined

  return {
    input: inputTokens,
    cached: inputTokenDetails.cacheReadTokens || undefined,
    output: outputTokens,
    thinking: outputTokenDetails.reasoningTokens || undefined,
  }
}

const MIN_SAVE_INTERVAL_MS = 500

/** How often a generating action checks whether the user asked it to stop. */
const CANCEL_POLL_MS = 1000

/** How long a stop waits for its last save before it ends the model call anyway. */
const STOP_SAVE_TIMEOUT_MS = 5000

/** A turn that is stored and ready to be answered. */
export interface Turn extends Pick<ChatRequest, 'provider' | 'model' | 'custom' | 'modelOptions' | 'personalContext'> {
  languageModel: LanguageModel
  messagesContext: ModelMessage[]
  streamId: string
  streamingMessageId: Id<'messages'>
  userMessageId?: Id<'messages'>
  /** The reply replaces existing messages, which must survive until it has something to show. */
  replaces?: boolean
}

interface ReplyArgs extends Turn {
  ctx: ActionCtx
  threadId: Id<'threads'>
}

/**
 * Starts the reply, or closes its row when the start itself throws: a row left streaming blocks
 * the thread until the stuck-stream sweep.
 */
export async function startReply(args: ReplyArgs) {
  try {
    return respondWithAiStream(args)
  }
  catch (error) {
    await closeFailedStart(args.ctx, args.streamId, args.replaces)
    throw error
  }
}

export async function closeFailedStart(ctx: ActionCtx, streamId: string, replaces = false) {
  await ctx.runMutation(internal.messages.finishStreaming, {
    streamId,
    ...(!replaces && {
      parts: [],
      error: { code: 'notStarted' },
    }),
  })
}

/**
 * Runs the model call and returns the AI SDK UI message stream response.
 *
 * We consume the full `result.stream` (not `textStream`): in AI SDK v7 `textStream`
 * silently drops error parts, and a throw inside `onError` is swallowed by the SDK,
 * which used to surface as an empty assistant message. `toUIMessageStream` turns those
 * error parts into explicit `error` chunks the client can display.
 */
function respondWithAiStream({
  ctx,
  threadId,
  provider,
  model,
  languageModel,
  custom,
  modelOptions,
  personalContext,
  messagesContext,
  streamId,
  streamingMessageId,
  userMessageId,
  replaces = false,
}: ReplyArgs) {
  // Parts accumulate in place and are persisted as-is, so text, reasoning and tool calls keep
  // their order instead of being flattened into one string plus a side array.
  const parts: ChatPart[] = []

  /** Set once the reply is finalized; stops the throttled save from overwriting it. */
  let settled = false
  let hasOutput = false
  /** How it ended, if not well. Never a part, as those go back to the model. */
  let replyError: ChatReplyError | undefined
  let isCutOff = false
  let usage: ChatTokenUsage | undefined
  /** Off when a step has no count, as the sum of the others would be too low. */
  let isCounted = true
  /** Output reached the database, so what this reply replaces is gone. */
  let isStored = false
  let saveInterval = MIN_SAVE_INTERVAL_MS
  function saveOutput() {
    hasOutput = true
    doSave()
  }
  function doSave() {
    // The first save discards what this reply replaces, so it has to carry real output.
    if (settled || (replaces && !hasOutput))
      return

    throttle(
      saveInterval,
      async () => {
        // Queued before the end: the closing mutation has the final content.
        if (settled)
          return

        // Deep-copied so a later mutation of `parts` cannot race the in-flight save.
        const json = JSON.stringify(parts)
        // Every save writes the whole reply, so a long one is saved less often: 2 seconds at 100 KB.
        saveInterval = Math.max(MIN_SAVE_INTERVAL_MS, json.length / 50)
        isStored = await ctx.runMutation(internal.messages.updateStreamingMessage, {
          messageId: streamingMessageId,
          streamId,
          parts: JSON.parse(json),
        }) || isStored
      },
      // Per message: streams sharing a key would drop each other's saves.
      { trailing: true, key: streamingMessageId },
    )
  }

  /** All there is to store at the end. */
  const finalContent = () => ({
    parts: jsonClone(parts),
    error: replyError,
    cutOff: isCutOff || undefined,
    usage,
  })

  /** The last save of a stopped reply. */
  async function saveStopped() {
    settled = true
    if (replaces && !hasOutput)
      return

    const kept = await ctx.runMutation(internal.messages.updateStreamingMessage, {
      messageId: streamingMessageId,
      streamId,
      ...finalContent(),
      isStreaming: false,
    })
    isStored ||= kept
  }

  // Convex actions get no abort signal, so a `stop` request is polled and turned into a
  // local abort. The interval is a floor: each poll is a Convex query, and a stop that
  // lands within it costs at most this long.
  const cancelController = new AbortController()
  let cancelTimer: ReturnType<typeof setInterval> | undefined
  function startCancelWatch() {
    cancelTimer ??= setInterval(() => {
      ctx.runQuery(internal.messages.isCancelRequested, { messageId: streamingMessageId, streamId })
        .then(async (requested) => {
          if (!requested)
            return

          stopCancelWatch()
          // First, because Convex kills the action over the abort's uncaught error.
          const timeout = setTimeout(() => cancelController.abort(), STOP_SAVE_TIMEOUT_MS)
          await saveStopped().catch(error => console.error('[chat] could not save a stopped reply:', error))
          clearTimeout(timeout)
          cancelController.abort()
        })
        .catch(() => {})
    }, CANCEL_POLL_MS)
  }
  function stopCancelWatch() {
    if (cancelTimer) {
      clearInterval(cancelTimer)
      cancelTimer = undefined
    }
  }

  // Prompt caching. Without markers every turn of a thread re-sends the whole window at full
  // input price, even though each turn's text is a superset of the previous one.
  // A custom provider's id says nothing, but its type does.
  const cachingStrategy = cachingStrategyFor(isCustomProviderId(provider) && custom?.type === 'anthropic'
    ? 'anthropic'
    : provider)
  const prompt = {
    instructions: buildSystemPrompt({ model, modelSettings: modelOptions }, personalContext),
    messages: messagesContext,
  }
  const cacheable = cachingStrategy === 'anthropic-explicit'
    ? withAnthropicCacheBreakpoints(prompt)
    : prompt
  const cacheProviderOptions = cachingCallProviderOptions(cachingStrategy, threadId)
  const thinking = thinkingSettings(provider, modelOptions.thinking)

  const result = streamText({
    model: withReplyLimit(withProviderErrorInStream(languageModel)),
    // Would repeat a call whose stream begins with an error, and keep the user waiting to hear of it.
    maxRetries: 0,
    instructions: cacheable.instructions,
    messages: cacheable.messages,
    reasoning: thinking.reasoning,
    providerOptions: {
      ...cacheProviderOptions,
      ...thinking.providerOptions,
      // Both have something for OpenAI.
      openai: {
        ...cacheProviderOptions?.openai,
        ...thinking.providerOptions?.openai,
      },
    },
    temperature: modelOptions.temperature,
    topP: modelOptions.topP,
    maxOutputTokens: modelOptions.maxOutputTokens,
    abortSignal: cancelController.signal,
    // Built-in tools are opt-in per model; multi-step tool loops are capped (issue #42).
    tools: modelOptions.tools ? chatTools : undefined,
    stopWhen: modelOptions.tools
      ? stepCountIs(MAX_TOOL_STEPS)
      : undefined,
    onChunk: ({ chunk }) => {
      if (chunk.type === 'text-delta' && chunk.text) {
        appendTextPart(parts, chunk.text)
        saveOutput()
        return
      }

      if (chunk.type === 'reasoning-delta' && chunk.text) {
        appendReasoningPart(parts, chunk.text)
        saveOutput()
        return
      }

      // A new step in a multi-step loop; the boundary is part of the reply's shape.
      if (chunk.type === 'start-step') {
        parts.push({ type: 'step-start' })
        doSave()
        return
      }

      if (chunk.type === 'tool-call') {
        upsertToolPart(parts, {
          toolCallId: chunk.toolCallId,
          toolName: chunk.toolName,
          input: chunk.input,
          state: 'input-available',
        })
        saveOutput()
        return
      }

      if (chunk.type === 'tool-result') {
        upsertToolPart(parts, {
          toolCallId: chunk.toolCallId,
          toolName: chunk.toolName,
          input: chunk.input,
          output: chunk.output,
          state: 'output-available',
        })
        saveOutput()
        return
      }

      if (chunk.type === 'tool-error') {
        upsertToolPart(parts, {
          toolCallId: chunk.toolCallId,
          toolName: chunk.toolName,
          input: chunk.input,
          errorText: getErrorMessage(chunk.error as Error) ?? 'Tool call failed',
          state: 'output-error',
        })
        saveOutput()
        return
      }

      if (chunk.type === 'finish-step') {
        isCounted &&= !!toTokenUsage(chunk.usage)
        return
      }

      // Cache accounting is the only evidence caching engaged: a marker on a prefix below the
      // provider's minimum caches nothing and reports no error, so log the read/write counts
      // rather than leaving "is caching working?" unanswerable.
      if (chunk.type === 'finish') {
        usage = isCounted
          ? toTokenUsage(chunk.totalUsage)
          : undefined
        const { noCacheTokens, cacheReadTokens, cacheWriteTokens } = chunk.totalUsage.inputTokenDetails
        console.warn(`[chat] usage ${provider}/${model}: in=${chunk.totalUsage.inputTokens} noCache=${noCacheTokens} cacheRead=${cacheReadTokens} cacheWrite=${cacheWriteTokens}`)
      }
    },
    onError: ({ error }) => {
      console.error('[chat] model stream error:', error)
      replyError = toReplyError(error)
    },
  })

  const uiStream = toUIMessageStream({
    stream: result.stream,
    // Reasoning is persisted and streamed so thinking-capable models can show it.
    sendReasoning: true,
    // Only `start`/`finish` carry metadata. Returning it for every part made the SDK
    // emit a redundant `message-metadata` chunk after each token, bloating the stream.
    messageMetadata: ({ part }) => part.type === 'start' || part.type === 'finish'
      ? {
        messageId: streamingMessageId,
        userMessageId,
        streamId,
      } satisfies ChatStreamMetadata
      : undefined,
    // Also asked for the text of a failed tool call, which does not end the reply.
    onError: error => cancelController.signal.aborted
      ? 'Stopped'
      : toReplyError(error).detail!,
    onEnd: async ({ outcome, finishReason }) => {
      stopCancelWatch()
      isCutOff = finishReason === 'length'
      // A failure of the stream itself is no part of it. One that a stop caused is none.
      if (cancelController.signal.aborted)
        replyError = undefined
      else if (outcome.status === 'failed')
        replyError ??= toReplyError(outcome.error)

      // The final content goes with the closing mutation: a throttled save may be dropped or still
      // in flight, and closing clears `streamId`, which makes a late one a no-op. A replacement
      // without output sends none, so it is abandoned.
      settled = true
      const finished = await ctx.runMutation(internal.messages.finishStreaming, {
        streamId,
        ...(!replaces || hasOutput) && finalContent(),
      })
      isStored ||= finished

      // Stopped, and ended by itself before the poll noticed.
      if (!finished)
        await saveStopped()
      await ctx.runMutation(internal.threads.updateThreadInfo, {
        threadId,
        timestamp: Date.now(),
      })
    },
  })

  // Reported once everything is saved, in a chunk of its own: a stop can win against output already
  // streamed, and an aborted stream carries no `finish`.
  const reportedStream = uiStream.pipeThrough(new TransformStream<UIMessageChunk, UIMessageChunk>({
    flush: (controller) => {
      controller.enqueue({
        type: 'message-metadata',
        messageMetadata: {
          discarded: replaces
            ? !isStored
            : undefined,
          error: replyError,
          cutOff: isCutOff || undefined,
          usage,
        } satisfies Partial<ChatStreamMetadata>,
      })
    },
  }))

  // Last, so a throw above cannot leave the poll running.
  startCancelWatch()

  return createUIMessageStreamResponse({
    stream: reportedStream,
    headers: {
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}
