import type { ChatAttachment, ChatPart, ChatStreamMetadata, PersonalContext } from '@local/common/src/chat'
import type { LanguageModel, ModelMessage, UIMessageChunk, UserContent } from 'ai'
import type { HonoWithConvex } from 'convex-helpers/server/hono'
import type { Id } from '../../convex/_generated/dataModel'
import type { ActionCtx } from '../../convex/_generated/server'
import RateLimiter, { MINUTE } from '@convex-dev/rate-limiter'
import { zValidator } from '@hono/zod-validator'
import { appendReasoningPart, appendTextPart, CHAT_ATTACHMENT_LIMITS, CHAT_INPUT_LIMITS, matchesAttachmentAccept, upsertToolPart, windowChatHistory } from '@local/common/src/chat'
import { randomStr } from '@namesmt/utils'
import { createUIMessageStreamResponse, stepCountIs, streamText, toUIMessageStream } from 'ai'
import { ConvexError } from 'convex/values'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { throttle } from 'kontroll'
import { z } from 'zod'
import { api, components, internal } from '../../convex/_generated/api'
import { getErrorMessage, normalizePossibleSDKError } from '../../utils/error'
import { ownerMismatch } from '../functions/threads/utils'
import { getAgentModel, getModelAttachmentAccept, withProviderErrorAsText } from '../utils/agent'
import { cachingCallProviderOptions, cachingStrategyFor, withAnthropicCacheBreakpoints } from '../utils/caching'
import { buildModelMessages, buildSystemPrompt, historyBeforeMessage } from '../utils/message'
import { chatTools } from '../utils/tools'

const rateLimiter = new RateLimiter(components.rateLimiter, {
  aiChat: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 3,
  },
  /**
   * Deployment-wide ceiling.
   *
   * `aiChat` is keyed per caller, and a guest's key is a `lockerKey` the client picks at
   * thread creation — free and unauthenticated — so a fresh thread buys a fresh bucket. This
   * one is shared by every caller, bounding what the deployment can spend between human
   * interventions with a limit no new key escapes. Generous enough that a normal group never
   * notices it; lower it where the deployment is publicly reachable.
   */
  aiChatGlobal: {
    kind: 'fixed window',
    rate: 120,
    period: MINUTE,
    capacity: 120,
  },
})

/** Maximum tool-calling steps per response (issue #42). */
const MAX_TOOL_STEPS = 5

/** Deep copy of plain JSON data; the Convex isolate does not guarantee `structuredClone`. */
function jsonClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value))
}

/**
 * Whether the caller may rewrite the thread's history.
 *
 * `assertThreadAccess` only asks "may you see this thread": a share recipient legitimately
 * can, which is why edit and regenerate need a stricter question. Both destroy content —
 * regenerate overwrites a reply in place, edit drops every later message — so they are
 * owner-only. A thread claimed by a user is owned by that user; an anonymous thread has no
 * owner beyond the `lockerKey` that created it.
 */
function assertOwnsThread(
  thread: { userId?: string },
  { userIdentity, lockerKey }: { userIdentity: { subject: string } | null, lockerKey?: string },
) {
  if (!ownerMismatch(thread, userIdentity?.subject, lockerKey))
    return

  throw new ConvexError('Only the thread owner can change its messages')
}

/** How often a generating action checks whether the user asked it to stop. */
const CANCEL_POLL_MS = 1000

/** How long a stop waits for its last save before it ends the model call anyway. */
const STOP_SAVE_TIMEOUT_MS = 5000

/** Attachment reference as sent by the client after uploading to Convex file storage. */
const attachmentReferenceSchema = z.object({
  storageId: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number(),
})

type AttachmentReference = z.infer<typeof attachmentReferenceSchema>

interface ResolvedAttachment {
  meta: Omit<ChatAttachment, 'storageId'> & { storageId: Id<'_storage'> }
  data: Uint8Array
}

/**
 * Validates the client-provided attachment references against the actual stored
 * blobs and the model capabilities, returning the bytes for the model call.
 *
 * The server never trusts the client-declared size/type: those are re-derived from
 * the stored blob so a client cannot smuggle an oversized file past the limits.
 */
async function resolveAttachments(
  ctx: ActionCtx,
  attachments: AttachmentReference[],
  accept: readonly string[],
): Promise<ResolvedAttachment[]> {
  if (!attachments.length)
    return []

  if (attachments.length > CHAT_ATTACHMENT_LIMITS.maxCount)
    throw new ConvexError(`Too many attachments (max ${CHAT_ATTACHMENT_LIMITS.maxCount})`)

  const seenStorageIds = new Set<string>()
  const resolved: ResolvedAttachment[] = []

  for (const attachment of attachments) {
    if (seenStorageIds.has(attachment.storageId))
      throw new ConvexError('Duplicate attachment')
    seenStorageIds.add(attachment.storageId)

    let blob: Blob | null
    try {
      blob = await ctx.storage.get(attachment.storageId as Id<'_storage'>)
    }
    catch {
      blob = null
    }
    if (!blob)
      throw new ConvexError(`Attachment "${attachment.name}" was not found or has expired`)

    if (blob.size > CHAT_ATTACHMENT_LIMITS.maxFileSize)
      throw new ConvexError(`Attachment "${attachment.name}" exceeds the ${Math.round(CHAT_ATTACHMENT_LIMITS.maxFileSize / 1024 / 1024)} MiB limit`)

    const type = blob.type || attachment.type || 'application/octet-stream'
    if (!matchesAttachmentAccept(type, attachment.name, accept))
      throw new ConvexError(`Model does not support the type of attachment "${attachment.name}" (${type})`)

    resolved.push({
      meta: {
        storageId: attachment.storageId as Id<'_storage'>,
        name: attachment.name,
        type,
        size: blob.size,
      },
      data: new Uint8Array(await blob.arrayBuffer()),
    })
  }

  return resolved
}

/** The prompt for a new turn: the thread up to the just stored user message, with its files. */
async function buildTurnContext(
  ctx: ActionCtx,
  { threadId, lockerKey, replyId, attachments }: { threadId: Id<'threads'>, lockerKey?: string, replyId: Id<'messages'>, attachments: ResolvedAttachment[] },
) {
  const messages = await ctx.runQuery(api.messages.listByThread, { threadId, lockerKey })

  // Capped to a recent window so a long thread cannot grow the prompt (and its cost) without
  // bound. One stored message can expand into several prompt messages (an assistant turn plus its
  // tool results).
  const messagesContext = await buildModelMessages(windowChatHistory(historyBeforeMessage(messages, replyId)))

  const lastMessage = messagesContext.at(-1)
  if (attachments.length > 0 && lastMessage?.role === 'user') {
    const text = typeof lastMessage.content === 'string'
      ? lastMessage.content
      : (lastMessage.content.find(part => part.type === 'text') as { text?: string } | undefined)?.text ?? ''

    const userContent: UserContent = [
      { type: 'text', text },
    ]
    for (const attachment of attachments) {
      userContent.push({
        type: 'file',
        data: attachment.data,
        mediaType: attachment.meta.type,
      })
    }
    lastMessage.content = userContent
  }

  return messagesContext
}

export const chatApp: HonoWithConvex<ActionCtx> = new Hono()
chatApp
  .use(cors())
  .post(
    '/stream',
    zValidator('form', z.object({
      threadId: z.string(),
      provider: z.string(),
      model: z.string(),
      apiKey: z.optional(z.string()),
      content: z.optional(z.string().max(CHAT_INPUT_LIMITS.maxContentLength)),
      /**
       * JSON-encoded array of `{ storageId, name, type, size }`, produced by uploading
       * the files to the URLs issued by `api.files.generateUploadUrl`.
       */
      attachments: z.preprocess(
        (arg) => {
          if (arg === undefined || arg === null || arg === '')
            return []
          if (typeof arg === 'string') {
            try {
              return JSON.parse(arg)
            }
            catch {
              return arg
            }
          }
          return arg
        },
        z.array(attachmentReferenceSchema),
      ),
      /**
       * Per-model accept list declared by the client. Only honored for BYOK providers,
       * where the user owns the model configuration; the hosted provider's capabilities
       * stay authoritative on the server.
       */
      attachmentAccept: z.preprocess(
        (arg) => {
          if (arg === undefined || arg === null || arg === '')
            return []
          if (typeof arg === 'string') {
            try {
              return JSON.parse(arg)
            }
            catch {
              return []
            }
          }
          return arg
        },
        z.array(z.string()),
      ),
      /**
       * Generation profile + persona traits for the selected model (issues #43/#44).
       */
      modelOptions: z.preprocess(
        (arg) => {
          if (arg === undefined || arg === null || arg === '')
            return {}
          if (typeof arg === 'string') {
            try {
              return JSON.parse(arg)
            }
            catch {
              return {}
            }
          }
          return arg
        },
        z.object({
          temperature: z.optional(z.number().min(0).max(2)),
          topP: z.optional(z.number().min(0).max(1)),
          maxOutputTokens: z.optional(z.number().int().positive().max(CHAT_INPUT_LIMITS.maxOutputTokens)),
          traits: z.optional(z.string().max(CHAT_INPUT_LIMITS.maxContextLength)),
          tools: z.optional(z.boolean()),
        }),
      ),
      /**
       * Personal context about the user, injected into the system prompt (issue #44).
       */
      personalContext: z.preprocess(
        (arg) => {
          if (arg === undefined || arg === null || arg === '')
            return {}
          if (typeof arg === 'string') {
            try {
              return JSON.parse(arg)
            }
            catch {
              return {}
            }
          }
          return arg
        },
        z.object({
          aboutYou: z.optional(z.string().max(CHAT_INPUT_LIMITS.maxContextLength)),
          customInstructions: z.optional(z.string().max(CHAT_INPUT_LIMITS.maxContextLength)),
        }),
      ),
      streamId: z.optional(z.string()),
      /**
       * Message attribution. Only `from` is honoured; `uid` is server-derived, so a client
       * cannot claim another author. Bounded because the nickname is echoed into the model's
       * prompt header.
       */
      context: z.optional(z.string().transform((val) => {
        const parsed = JSON.parse(val)
        return {
          from: z.string().max(CHAT_INPUT_LIMITS.maxContextLength).optional().parse(parsed?.from),
        }
      })),
      resumeStreamId: z.optional(z.string()),
      /** Assistant message to regenerate in place, dropping the reply it currently holds. */
      regenerateMessageId: z.optional(z.string()),
      /**
       * User message to rewrite. The replies that followed it are dropped, since they
       * answered the old text.
       */
      editMessageId: z.optional(z.string()),
      lockerKey: z.optional(z.string()),
    }).refine(
      data => data.content !== undefined
        || data.resumeStreamId !== undefined
        || data.attachments.length > 0
        || data.regenerateMessageId !== undefined
        || data.editMessageId !== undefined,
      {
        message: `Either 'content', 'resumeStreamId', 'regenerateMessageId', 'editMessageId' or 'attachments' must be provided.`,
        path: [
          'content',
          'resumeStreamId',
          'regenerateMessageId',
          'editMessageId',
          'attachments',
        ],
      },
    )),
    async (c) => {
      const {
        threadId: _threadId,
        provider,
        model,
        apiKey,
        content,
        attachments: attachmentReferences,
        attachmentAccept,
        modelOptions = {},
        personalContext = {},
        context = {},
        resumeStreamId,
        regenerateMessageId,
        editMessageId,
        lockerKey,
      } = c.req.valid('form')
      let { streamId } = c.req.valid('form')

      // getUserIdentity on HTTP Action will throw if not authenticated 🤦‍♂️
      const userIdentity = await c.env.auth.getUserIdentity().catch(() => null)

      if (userIdentity === null && !lockerKey)
        throw new ConvexError({ msg: 'Not authenticated' })

      // The per-caller bucket is keyed on identity where we have one; a guest's `lockerKey`
      // is client-chosen, so it is only ever a fairness hint. The global bucket is what
      // actually bounds spend.
      await Promise.all([
        rateLimiter.limit(c.env, 'aiChatGlobal', { key: 'deployment', throws: true }),
        rateLimiter.limit(c.env, 'aiChat', { key: userIdentity?.subject ?? lockerKey, throws: true }),
      ])

      // Checks the id and the permission
      const thread = await c.env.runQuery(api.threads.get, { threadId: _threadId, lockerKey })
      const threadId = thread._id

      let streamingMessageId: Id<'messages'>

      // Disable SSE resume, if you want SSE resume, implement a pub-sub.
      if (resumeStreamId)
        throw new ConvexError('SSE stream resume is disabled')

      // Regenerate: replay the thread without the old reply and write the new one in place.
      if (regenerateMessageId && !content) {
        if (thread.frozen)
          throw new ConvexError(`Can't regenerate in a frozen thread`)

        assertOwnsThread(thread, { userIdentity, lockerKey })

        const target = await c.env.runQuery(internal.messages.getById, { messageId: regenerateMessageId })
        if (!target || target.role !== 'assistant' || target.threadId !== threadId)
          throw new ConvexError('Message to regenerate not found')

        // The reply keeps its own provider, so a key for any other one must not reach it. The
        // hosted chain never uses the caller's key.
        if (target.provider !== 'hosted' && target.provider !== provider)
          throw new ConvexError({ status: 400, msg: `This reply can only be regenerated with "${target.provider}" and its API key` })

        // Built before the mutation, so an unusable request changes nothing.
        const languageModel = getAgentModel({ provider: target.provider, model: target.model, apiKey })

        // Only the turns before this reply: it is answering the message that prompted it, so
        // including later messages would make the model reply to the newest one instead.
        const history = await c.env.runQuery(api.messages.listByThread, { threadId, lockerKey })
        const messagesContext = await buildModelMessages(
          windowChatHistory(historyBeforeMessage(history, target._id)),
        )

        streamId = `stream-${Date.now()}_${randomStr(4)}`
        streamingMessageId = target._id
        await c.env.runMutation(internal.messages.restartStreamingMessage, {
          messageId: streamingMessageId,
          streamId,
        })

        return startReply({
          ctx: c.env,
          threadId,
          lockerKey,
          provider: target.provider,
          model: target.model,
          languageModel,
          modelOptions,
          personalContext,
          messagesContext,
          streamId,
          streamingMessageId,
          userMessageId: undefined,
          replaces: true,
        })
      }

      // Edit: rewrite a user message, drop the replies that answered the old text, and
      // generate a fresh answer.
      if (editMessageId) {
        if (thread.frozen)
          throw new ConvexError(`Can't edit a message in a frozen thread`)
        if (!content)
          throw new ConvexError('Edited message must have content')

        assertOwnsThread(thread, { userIdentity, lockerKey })

        const target = await c.env.runQuery(internal.messages.getById, { messageId: editMessageId })
        if (!target || target.role !== 'user' || target.threadId !== threadId)
          throw new ConvexError('Message to edit not found')

        const current = await c.env.runQuery(api.messages.listByThread, { threadId, lockerKey })

        // Built before the mutation, so an unusable request changes nothing.
        const languageModel = getAgentModel({ provider, model, apiKey })
        const parts = [
          { type: 'text' as const, text: content },
        ]
        const messagesContext = await buildModelMessages(
          windowChatHistory([
            ...historyBeforeMessage(current, target._id),
            { ...target, parts },
          ]),
        )

        streamId = `stream-${Date.now()}_${randomStr(4)}`
        streamingMessageId = await c.env.runMutation(internal.messages.editUserMessageAndRestart, {
          messageId: target._id,
          parts,
          streamId,
          provider,
          model,
        })

        return startReply({
          ctx: c.env,
          threadId,
          lockerKey,
          provider,
          model,
          languageModel,
          modelOptions,
          personalContext,
          messagesContext,
          streamId,
          streamingMessageId,
          userMessageId: target._id,
          replaces: true,
        })
      }

      // On new stream
      if (content || attachmentReferences.length > 0) {
        if (thread.frozen)
          throw new ConvexError(`Can't send new messages to frozen thread`)

        // A client-supplied `streamId` is claimed atomically inside `internalAddTurn`, where the
        // check and the insert share one serialisable mutation. Checking here instead would
        // let two concurrent requests both pass.
        streamId = streamId ?? `stream-${Date.now()}_${randomStr(4)}`

        // Validate attachments against the stored blobs + model capabilities before
        // persisting anything, so a rejected request leaves no trace. For BYOK models the
        // user-configured accept list is honored; the hosted model stays server-defined.
        const accept = provider === 'hosted'
          ? getModelAttachmentAccept({ provider, model })
          : (attachmentAccept.length
              ? attachmentAccept
              : getModelAttachmentAccept({ provider, model }))
        const languageModel = getAgentModel({ provider, model, apiKey })
        const resolvedAttachments = await resolveAttachments(c.env, attachmentReferences, accept)

        const turn = await c.env.runMutation(internal.messages.internalAddTurn, {
          threadId,
          parts: [
            { type: 'text', text: content ?? '' },
          ],
          context: { ...context, uid: userIdentity?.subject ?? 'N/A' },
          provider,
          model,
          attachments: resolvedAttachments.map(attachment => attachment.meta),
          streamId,
        })

        let messagesContext: ModelMessage[]
        try {
          messagesContext = await buildTurnContext(c.env, {
            threadId,
            lockerKey,
            replyId: turn.replyId,
            attachments: resolvedAttachments,
          })
        }
        catch (error) {
          await closeFailedStart(c.env, streamId)
          throw error
        }

        return startReply({
          ctx: c.env,
          threadId,
          lockerKey,
          provider,
          model,
          languageModel,
          modelOptions,
          personalContext,
          messagesContext,
          streamId,
          streamingMessageId: turn.replyId,
          userMessageId: turn.userMessageId,
        })
      }
      else {
        throw new ConvexError('Unexpected')
      }
    },
  )

interface RespondWithAiStreamArgs {
  ctx: ActionCtx
  threadId: Id<'threads'>
  lockerKey?: string
  provider: string
  model: string
  languageModel: LanguageModel
  /** Generation profile + persona traits configured for the model (issues #43/#44). */
  modelOptions?: {
    temperature?: number
    topP?: number
    maxOutputTokens?: number
    traits?: string
    tools?: boolean
  }
  /** Personal context about the user (issue #44). */
  personalContext?: PersonalContext
  messagesContext: ModelMessage[]
  streamId: string
  streamingMessageId: Id<'messages'>
  userMessageId?: Id<'messages'>
  /** The reply replaces existing messages, which must survive until it has something to show. */
  replaces?: boolean
}

/**
 * Starts the reply, or closes its row when the start itself throws: a row left streaming blocks
 * the thread until the stuck-stream sweep.
 */
async function startReply(args: RespondWithAiStreamArgs) {
  try {
    return respondWithAiStream(args)
  }
  catch (error) {
    await closeFailedStart(args.ctx, args.streamId, args.replaces)
    throw error
  }
}

async function closeFailedStart(ctx: ActionCtx, streamId: string, replaces = false) {
  await ctx.runMutation(internal.messages.finishStreaming, {
    streamId,
    parts: replaces
      ? undefined
      : [
          { type: 'text', text: 'Error encountered, the reply could not be started' },
        ],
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
  lockerKey,
  provider,
  model,
  languageModel,
  modelOptions = {},
  personalContext = {},
  messagesContext,
  streamId,
  streamingMessageId,
  userMessageId,
  replaces = false,
}: RespondWithAiStreamArgs) {
  // Parts accumulate in place and are persisted as-is, so text, reasoning and tool calls keep
  // their order instead of being flattened into one string plus a side array.
  const parts: ChatPart[] = []

  /** Set once the reply is finalized; stops the throttled save from overwriting it. */
  let settled = false
  /** The model said something, as opposed to a provider failure reported as text. */
  let hasOutput = false
  let providerFailed = false
  /** Output reached the database, so what this reply replaces is gone. */
  let isStored = false
  function saveOutput() {
    hasOutput ||= !providerFailed
    doSave()
  }
  function doSave() {
    // The first save discards what this reply replaces, so it has to carry real output.
    if (settled || (replaces && !hasOutput))
      return

    throttle(
      500,
      async () => {
        // Queued before the end: the closing mutation has the final content.
        if (settled)
          return

        isStored = await ctx.runMutation(internal.messages.updateStreamingMessage, {
          messageId: streamingMessageId,
          streamId,
          // Deep-copied so a later mutation of `parts` cannot race the in-flight save.
          parts: jsonClone(parts),
          lockerKey,
        }) || isStored
      },
      // Kontroll keys on `fn.toString()` by default, and every stream builds an identical
      // closure — so concurrent streams in one isolate shared a slot and only the first
      // callback survived: the other stream's text was not saved. Key it per message.
      { trailing: true, key: streamingMessageId },
    )
  }

  /** The last save of a stopped reply. */
  async function saveStopped() {
    settled = true
    if (replaces && !hasOutput)
      return

    const kept = await ctx.runMutation(internal.messages.updateStreamingMessage, {
      messageId: streamingMessageId,
      streamId,
      parts: jsonClone(parts),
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
  const cachingStrategy = cachingStrategyFor(provider)
  const prompt = {
    instructions: buildSystemPrompt({ model, modelSettings: modelOptions }, personalContext),
    messages: messagesContext,
  }
  const cacheable = cachingStrategy === 'anthropic-explicit'
    ? withAnthropicCacheBreakpoints(prompt)
    : prompt
  const cacheProviderOptions = cachingCallProviderOptions(cachingStrategy, threadId)

  const result = streamText({
    // Provider failures are converted to normal text output, see `withProviderErrorAsText`.
    model: withProviderErrorAsText(languageModel, () => { providerFailed = true }),
    instructions: cacheable.instructions,
    messages: cacheable.messages,
    ...(cacheProviderOptions
      ? { providerOptions: cacheProviderOptions }
      : {}),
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

      // Cache accounting is the only evidence caching engaged: a marker on a prefix below the
      // provider's minimum caches nothing and reports no error, so log the read/write counts
      // rather than leaving "is caching working?" unanswerable.
      if (chunk.type === 'finish') {
        const { noCacheTokens, cacheReadTokens, cacheWriteTokens } = chunk.totalUsage.inputTokenDetails
        console.warn(`[chat] usage ${provider}/${model}: in=${chunk.totalUsage.inputTokens} noCache=${noCacheTokens} cacheRead=${cacheReadTokens} cacheWrite=${cacheWriteTokens}`)
      }
    },
    // Errors are surfaced as `error` parts on `result.stream`; just log them here.
    onError: ({ error }) => { console.error('[chat] model stream error:', error) },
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
        resuming: false,
      } satisfies ChatStreamMetadata
      : undefined,
    onError: (error) => {
      // A user-requested stop aborts the call, which surfaces here as an abort error. It is
      // not a failure, so it is not written into the reply.
      if (cancelController.signal.aborted)
        return 'Stopped'

      const normalized = normalizePossibleSDKError(error)
      const errorMessage = getErrorMessage(normalized) ?? 'Unknown error'
      appendTextPart(parts, `\n\nError encountered, stream stopped: ${normalized?.name
        ? `[${normalized.name}]: `
        : ''}${errorMessage}`)
      doSave()
      return errorMessage
    },
    onEnd: async () => {
      stopCancelWatch()

      // The final content goes with the closing mutation: a throttled save may be dropped or still
      // in flight, and closing clears `streamId`, which makes a late one a no-op. A replacement
      // without output sends none, so it is abandoned.
      settled = true
      const finalParts = replaces && !hasOutput
        ? undefined
        : jsonClone(parts)
      const finished = await ctx.runMutation(internal.messages.finishStreaming, { streamId, parts: finalParts })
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
  const reportedStream = replaces
    ? uiStream.pipeThrough(new TransformStream<UIMessageChunk, UIMessageChunk>({
        flush: (controller) => {
          controller.enqueue({
            type: 'message-metadata',
            messageMetadata: { discarded: !isStored } satisfies Partial<ChatStreamMetadata>,
          })
        },
      }))
    : uiStream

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
