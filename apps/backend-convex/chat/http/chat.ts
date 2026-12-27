import type { ModelMessage } from 'ai'
import type { HonoWithConvex } from 'convex-helpers/server/hono'
import type { UserIdentity } from 'convex/server'
import type { Doc } from '../../convex/_generated/dataModel'
import type { ActionCtx } from '../../convex/_generated/server'
import type { Turn } from './reply'
import type { ChatRequest, ResolvedAttachment } from './request'
import { zValidator } from '@hono/zod-validator'
import { windowChatHistory } from '@local/common/src/chat'
import { randomStr } from '@namesmt/utils'
import { ConvexError } from 'convex/values'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { internal } from '../../convex/_generated/api'
import { assertThreadOwner } from '../functions/threads/utils'
import { getAgentModel, getHostedAttachmentAccept } from '../utils/agent'
import { resolveHostedModel } from '../utils/hosted'
import { buildModelMessages } from '../utils/message'
import { rateLimiter } from '../utils/rate-limiter'
import { openApiKey, sealApiKey } from '../utils/sealed-key'
import { closeFailedStart, startReply } from './reply'
import { acceptLegacyForm, chatRequestSchema, loadPromptFiles, resolveAttachments, sealRequestSchema } from './request'

export const chatApp: HonoWithConvex<ActionCtx> = new Hono()
chatApp
  .use(cors())
  .post('/stream', acceptLegacyForm, zValidator('json', chatRequestSchema), async (c) => {
    const request = c.req.valid('json')
    const { lockerKey } = request

    // getUserIdentity on HTTP Action will throw if not authenticated 🤦‍♂️
    const userIdentity = await c.env.auth.getUserIdentity().catch(() => null)

    if (userIdentity === null && !lockerKey)
      throw new ConvexError({ msg: 'Not authenticated' })

    // Checks the id and the permission
    const thread = await c.env.runQuery(internal.threads.getForWriting, { threadId: request.threadId, lockerKey })

    // One after another, so a refused request takes nothing from the limit everybody shares.
    await rateLimiter.limit(c.env, 'aiChat', { key: userIdentity?.subject ?? lockerKey, throws: true })
    await rateLimiter.limit(c.env, 'aiChatGlobal', { throws: true })

    if (thread.frozen)
      throw new ConvexError(`Can't write in a frozen thread`)

    // Before anything is written. The hosted models never use the caller's key.
    const apiKey = request.sealedKey && request.provider !== 'hosted'
      ? await openApiKey(request.sealedKey, { ...request, userIdentity })
      : request.apiKey

    const args: PrepareArgs = {
      ctx: c.env,
      request: {
        ...request,
        apiKey,
        model: request.provider === 'hosted'
          ? resolveHostedModel(request.model)
          : request.model,
      },
      thread,
      userIdentity,
    }
    const turn = request.regenerateMessageId && !request.content
      ? await prepareRegenerate(args, request.regenerateMessageId)
      : request.editMessageId
        ? await prepareEdit(args, request.editMessageId)
        : await prepareNewTurn(args)

    return startReply({ ctx: c.env, threadId: thread._id, ...turn })
  })
  .post('/keys/seal', zValidator('json', sealRequestSchema), async (c) => {
    const { apiKey, remember, ...use } = c.req.valid('json')
    const userIdentity = await c.env.auth.getUserIdentity().catch(() => null)

    if (userIdentity)
      await rateLimiter.limit(c.env, 'sealKey', { key: userIdentity.subject, throws: true })
    else
      await rateLimiter.limit(c.env, 'sealKeyAsGuest', { throws: true })

    c.header('Cache-Control', 'no-store')
    return c.json(await sealApiKey(apiKey, { ...use, userIdentity }, remember))
  })

interface PrepareArgs {
  ctx: ActionCtx
  request: ChatRequest
  thread: Doc<'threads'>
  userIdentity: UserIdentity | null
}

/** The files the model takes, as far as anybody told. */
function attachmentAcceptOf(request: ChatRequest, { provider, model }: Pick<ChatRequest, 'provider' | 'model'> = request) {
  return provider === 'hosted'
    ? getHostedAttachmentAccept(model)
    : request.attachmentAccept
}

/**
 * The prompt of these messages with their files. Capped to a recent window, so a long thread cannot
 * grow the prompt (and its cost) without bound. One stored message can expand into several prompt
 * messages (an assistant turn plus its tool results).
 */
async function buildPrompt(ctx: ActionCtx, history: Doc<'messages'>[], accept: readonly string[], loaded?: ResolvedAttachment[]) {
  const messages = windowChatHistory(history)
  return await buildModelMessages(messages, await loadPromptFiles(ctx, messages, accept, loaded))
}

function newStreamId() {
  return `stream-${Date.now()}_${randomStr(4)}`
}

/** Regenerate: replay the thread without the old reply and write the new one in place. */
async function prepareRegenerate({ ctx, request, thread, userIdentity }: PrepareArgs, messageId: string): Promise<Turn> {
  assertThreadOwner(thread, { userIdentity, lockerKey: request.lockerKey })

  const target = await ctx.runQuery(internal.messages.getById, { messageId })
  if (!target || target.role !== 'assistant' || target.threadId !== thread._id)
    throw new ConvexError('Message to regenerate not found')

  // The reply keeps its own provider, so a key for any other one must not reach it. The
  // hosted chain never uses the caller's key.
  const { provider } = target
  const model = provider === 'hosted'
    ? resolveHostedModel(target.model)
    : target.model
  if (provider !== 'hosted' && provider !== request.provider)
    throw new ConvexError({ status: 400, msg: `This reply can only be regenerated with "${provider}" and its API key` })

  // Built before the mutation, so an unusable request changes nothing.
  const languageModel = getAgentModel({ ...request, provider, model })

  // Only the turns before this reply: it is answering the message that prompted it, so
  // including later messages would make the model reply to the newest one instead.
  const history = await ctx.runQuery(internal.messages.historyBefore, { messageId: target._id })
  const messagesContext = await buildPrompt(ctx, history, attachmentAcceptOf(request, { provider, model }))

  const streamId = newStreamId()
  await ctx.runMutation(internal.messages.restartStreamingMessage, { messageId: target._id, streamId, model })

  return {
    provider,
    model,
    languageModel,
    custom: request.custom,
    modelOptions: request.modelOptions,
    personalContext: request.personalContext,
    messagesContext,
    streamId,
    streamingMessageId: target._id,
    replaces: true,
  }
}

/** Edit: rewrite a user message, drop the replies that answered the old text, and generate a fresh answer. */
async function prepareEdit({ ctx, request, thread, userIdentity }: PrepareArgs, messageId: string): Promise<Turn> {
  const { provider, model, content } = request
  if (!content)
    throw new ConvexError('Edited message must have content')

  assertThreadOwner(thread, { userIdentity, lockerKey: request.lockerKey })

  const target = await ctx.runQuery(internal.messages.getById, { messageId })
  if (!target || target.role !== 'user' || target.threadId !== thread._id)
    throw new ConvexError('Message to edit not found')

  const history = await ctx.runQuery(internal.messages.historyBefore, { messageId: target._id })

  // Built before the mutation, so an unusable request changes nothing.
  const languageModel = getAgentModel(request)
  const parts = [
    { type: 'text' as const, text: content },
  ]
  const messagesContext = await buildPrompt(ctx, [
    ...history,
    { ...target, parts },
  ], attachmentAcceptOf(request))

  const streamId = newStreamId()
  const streamingMessageId = await ctx.runMutation(internal.messages.editUserMessageAndRestart, {
    messageId: target._id,
    parts,
    streamId,
    provider,
    model,
  })

  return {
    provider,
    model,
    languageModel,
    custom: request.custom,
    modelOptions: request.modelOptions,
    personalContext: request.personalContext,
    messagesContext,
    streamId,
    streamingMessageId,
    userMessageId: target._id,
    replaces: true,
  }
}

async function prepareNewTurn({ ctx, request, thread, userIdentity }: PrepareArgs): Promise<Turn> {
  const { provider, model } = request
  if (!request.content && !request.attachments.length)
    throw new ConvexError('The message is empty')

  // Both before the mutation, so a rejected request leaves no trace.
  const accept = attachmentAcceptOf(request)
  const languageModel = getAgentModel(request)
  const attachments = await resolveAttachments(ctx, request.attachments, accept)

  // `internalAddTurn` claims the client's id: only there are the check and the insert one step.
  const streamId = request.streamId ?? newStreamId()
  const { userMessageId, replyId } = await ctx.runMutation(internal.messages.internalAddTurn, {
    threadId: thread._id,
    parts: [
      { type: 'text', text: request.content ?? '' },
    ],
    context: { ...request.context, uid: userIdentity?.subject ?? 'N/A' },
    provider,
    model,
    attachments: attachments.map(attachment => attachment.meta),
    streamId,
  })

  let messagesContext: ModelMessage[]
  try {
    const history = await ctx.runQuery(internal.messages.historyBefore, { messageId: replyId })
    messagesContext = await buildPrompt(ctx, history, accept, attachments)
  }
  catch (error) {
    await closeFailedStart(ctx, streamId)
    throw error
  }

  return {
    provider,
    model,
    languageModel,
    custom: request.custom,
    modelOptions: request.modelOptions,
    personalContext: request.personalContext,
    messagesContext,
    streamId,
    streamingMessageId: replyId,
    userMessageId,
  }
}
