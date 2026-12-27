import type { Doc } from '../../../convex/_generated/dataModel'
import type { MutationCtx } from '../../../convex/_generated/server'
import { CHAT_HISTORY_LIMITS } from '@local/common/src/chat'
import { clearUndefined, objectPick } from '@namesmt/utils'
import { ConvexError, v } from 'convex/values'
import { internal } from '../../../convex/_generated/api'
import { internalMutation, internalQuery } from '../../../convex/_generated/server'
import { attachmentValidator } from '../../schema'
import { partValidator, replyErrorValidator, tokenUsageValidator } from '../../utils/validators'
import { deleteInBatches } from '../shared/batch-delete'
import { countMessages } from './utils'

/**
 * Stores a new turn: the user's message and the reply being generated for it.
 *
 * One mutation, so an edit can neither start between the two rows nor leave half a turn when it
 * wins. While an edit awaits its first output the turn is refused, because its prompt would be
 * built from the text the edit is about to replace.
 */
export const internalAddTurn = internalMutation({
  args: {
    threadId: v.id('threads'),
    parts: v.array(partValidator),
    context: v.optional(v.object({
      from: v.optional(v.string()),
      uid: v.optional(v.string()),
    })),
    attachments: v.optional(v.array(attachmentValidator)),
    streamId: v.string(),
    provider: v.string(),
    model: v.string(),
  },
  handler: async (ctx, { streamId, ...args }) => {
    // Claimed here, not by the caller: a mutation is serialisable, so this read and the insert
    // below cannot interleave with another claim.
    const claimed = await ctx.db
      .query('messages')
      .withIndex('by_stream_id', q => q.eq('streamId', streamId))
      .first()

    if (claimed)
      throw new ConvexError('streamId is already in use')

    await assertNoPendingEdit(ctx, args.threadId)

    await changeMessageCount(ctx, args.threadId, 2)

    const now = Date.now()
    const userMessageId = await ctx.db.insert('messages', { ...args, role: 'user', timestamp: now })
    const replyId = await ctx.db.insert('messages', {
      ...objectPick(args, ['threadId', 'provider', 'model']),
      role: 'assistant',
      parts: [],
      isStreaming: true,
      streamId,
      // Later than the question, so branching from that one does not include this.
      timestamp: now + 1,
      lastActivityAt: now,
    })

    return { userMessageId, replyId }
  },
})

/** Call it before changing the messages: a thread without a count yet has them counted here. */
async function changeMessageCount(ctx: MutationCtx, threadId: Doc<'threads'>['_id'], change: number) {
  const thread = await ctx.db.get('threads', threadId)
  if (thread)
    await ctx.db.patch('threads', threadId, { messageCount: await countMessages(ctx, thread) + change })
}

/** Discards what a regenerate or edit replaces. Runs in the same mutation as its first save. */
async function commitReplacement(ctx: MutationCtx, reply: Doc<'messages'>) {
  const edit = reply.awaitingOutput?.edit
  if (!edit) {
    return await ctx.db.patch('messages', reply._id, {
      awaitingOutput: undefined,
      error: undefined,
      cutOff: undefined,
      usage: undefined,
    })
  }

  const threadMessages = await ctx.db
    .query('messages')
    .withIndex('by_thread_and_timestamp', q => q.eq('threadId', reply.threadId))
    .collect()

  // Only up to the reply: anything sent after the edit started is not part of what it replaces.
  const later = threadMessages.slice(
    threadMessages.findIndex(message => message._id === edit.messageId) + 1,
    threadMessages.findIndex(message => message._id === reply._id),
  )
  await changeMessageCount(ctx, reply.threadId, 1 - later.length)

  for (const message of later)
    await ctx.db.delete('messages', message._id)
  await ctx.db.patch('messages', edit.messageId, { parts: edit.parts })
  await ctx.db.patch('messages', reply._id, { awaitingOutput: undefined })
}

/**
 * Closes a regenerate or edit that produced nothing, leaving the thread as it was. A regenerated
 * reply keeps `awaitingOutput`, which makes a late save from its action a no-op.
 */
async function abandonReplacement(ctx: MutationCtx, reply: Doc<'messages'>) {
  if (reply.awaitingOutput?.edit)
    return await ctx.db.delete('messages', reply._id)

  await ctx.db.patch('messages', reply._id, {
    isStreaming: false,
    streamId: undefined,
    cancelRequested: undefined,
    lastActivityAt: undefined,
  })
}

/** Saves the reply so far. Returns whether it was stored, which a stop can prevent. */
export const updateStreamingMessage = internalMutation({
  args: {
    messageId: v.id('messages'),
    /** The stream the caller is writing, so a stopped one cannot write into its successor. */
    streamId: v.string(),
    parts: v.array(partValidator),
    error: v.optional(replyErrorValidator),
    cutOff: v.optional(v.boolean()),
    usage: v.optional(tokenUsageValidator),
    isStreaming: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get('messages', args.messageId)
    // Deleted while streaming, or an edit stopped before its first output.
    if (!message)
      return false

    // A stop clears `streamId`, and the text produced up to it is still wanted.
    if (message.streamId !== args.streamId && message.stoppedStreamId !== args.streamId)
      return false

    if (message.awaitingOutput) {
      // Stopped or given up before its first output: the old content stays.
      if (!message.isStreaming)
        return false
      await commitReplacement(ctx, message)
    }

    await ctx.db.patch('messages', args.messageId, clearUndefined({
      parts: args.parts,
      error: args.error,
      cutOff: args.cutOff,
      usage: args.usage,
      isStreaming: args.isStreaming,
      lastActivityAt: livenessFor(args.isStreaming),
    }))

    // That was its last save, so an older one still in flight must not land after it.
    if (args.isStreaming === false)
      await ctx.db.patch('messages', args.messageId, { stoppedStreamId: undefined })

    return true
  },
})

/** Closes the stream. Returns whether the row holds its reply, as opposed to being stopped or abandoned. */
export const finishStreaming = internalMutation({
  args: {
    streamId: v.string(),
    /** The final content. A regenerate or edit that finishes without any is abandoned. */
    parts: v.optional(v.array(partValidator)),
    error: v.optional(replyErrorValidator),
    cutOff: v.optional(v.boolean()),
    usage: v.optional(tokenUsageValidator),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db
      .query('messages')
      .withIndex('by_stream_id', q =>
        q.eq('streamId', args.streamId))
      .filter(q => q.eq(q.field('isStreaming'), true))
      .first()

    if (!message)
      return false

    if (message.awaitingOutput) {
      if (!args.parts) {
        await abandonReplacement(ctx, message)
        return false
      }
      await commitReplacement(ctx, message)
    }

    await ctx.db.patch('messages', message._id, {
      streamId: undefined,
      isStreaming: false,
      cancelRequested: undefined,
      ...clearUndefined({
        parts: args.parts,
        error: args.error,
        cutOff: args.cutOff,
        usage: args.usage,
      }),
    })

    return true
  },
})

/**
 * Reads a message by id, for callers that already checked access. Takes any string, as they pass
 * on what the client sent; a malformed id finds nothing.
 */
export const getById = internalQuery({
  args: {
    messageId: v.string(),
  },
  handler: async (ctx, args) => {
    const messageId = ctx.db.normalizeId('messages', args.messageId)
    return messageId && await ctx.db.get('messages', messageId)
  },
})

function assertNotStreaming(messages: readonly Doc<'messages'>[]) {
  if (messages.some(message => message.isStreaming))
    throw new ConvexError({ status: 400, msg: 'A previous reply is still streaming or still closing. If nothing is streaming, try again in up to 20 minutes' })
}

/** Reads two messages, because nothing but the end of the reply before it can follow a pending edit's. */
async function assertNoPendingEdit(ctx: MutationCtx, threadId: Doc<'threads'>['_id']) {
  const last = await ctx.db
    .query('messages')
    .withIndex('by_thread_and_timestamp', q => q.eq('threadId', threadId))
    .order('desc')
    .take(2)

  assertNotStreaming(last.filter(message => message.awaitingOutput?.edit))
}

/**
 * The messages a reply to, or a rewrite of, the given one is based on: those before it, as many as
 * the prompt can use. For callers that already checked access.
 */
export const historyBefore = internalQuery({
  args: {
    messageId: v.id('messages'),
  },
  handler: async (ctx, args) => {
    const target = await ctx.db.get('messages', args.messageId)
    if (!target)
      throw new ConvexError('Message not found')

    const history: Doc<'messages'>[] = []
    let isBefore = false
    // Newest first, and stopping early: a long thread is not read in full.
    for await (const message of ctx.db
      .query('messages')
      .withIndex('by_thread_and_timestamp', q => q.eq('threadId', target.threadId).lte('timestamp', target.timestamp))
      .order('desc')) {
      if (message._id === target._id)
        isBefore = true
      else if (isBefore && !message.awaitingOutput?.edit)
        history.push(message)

      if (history.length === CHAT_HISTORY_LIMITS.maxMessages)
        break
    }

    return history.reverse()
  },
})

/**
 * Marks an assistant reply as being generated again in place, keeping its text until the new one
 * starts. Checked here, not by the caller, so of two simultaneous requests only one goes ahead.
 */
export const restartStreamingMessage = internalMutation({
  args: {
    messageId: v.id('messages'),
    streamId: v.string(),
    /** Another one than before, if that is gone. */
    model: v.string(),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get('messages', args.messageId)
    if (!message)
      throw new ConvexError('Message not found')

    // Someone else's new turn may stream beside this, but a pending edit may delete this reply.
    assertNotStreaming([message])
    await assertNoPendingEdit(ctx, message.threadId)

    await ctx.db.patch('messages', args.messageId, {
      isStreaming: true,
      streamId: args.streamId,
      model: args.model,
      awaitingOutput: {},
      cancelRequested: undefined,
      stoppedStreamId: undefined,
      lastActivityAt: Date.now(),
    })
  },
})

/**
 * Polled by the running action. Looks the message up by id, because a stop clears `streamId`. Any
 * other `streamId` than the action's own means it was stopped or closed, or that a newer
 * generation took over the row; a deleted row has nobody left to generate for.
 */
export const isCancelRequested = internalQuery({
  args: {
    messageId: v.id('messages'),
    streamId: v.string(),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get('messages', args.messageId)

    return message?.streamId !== args.streamId
  },
})

export const resolveStuckStreamMessages = internalMutation({
  args: { },
  handler: async (ctx) => {
    const cutoff = Date.now() - 10 * 60 * 1000

    // Streaming rows only: the index covers them, `isStreaming` is not indexed.
    const streaming = await ctx.db
      .query('messages')
      .withIndex('by_stream_id', q => q.gte('streamId', ''))
      .collect()

    const messages = streaming.filter(message => isStuckStream(message, cutoff))

    if (!messages.length)
      return

    for (const message of messages) {
      if (message.awaitingOutput) {
        await abandonReplacement(ctx, message)
        continue
      }

      await ctx.db.patch('messages', message._id, {
        isStreaming: false,
        streamId: undefined,
        cancelRequested: undefined,
        lastActivityAt: undefined,
        error: { code: 'timedOut' },
      })
    }
  },
})

/**
 * Opens the reply to a rewritten user message. The rewrite itself, and dropping every message that
 * answered the old text, wait for the reply's first output (`commitReplacement`): one mutation, so
 * a reader never observes the rewritten question next to the old answer.
 */
export const editUserMessageAndRestart = internalMutation({
  args: {
    messageId: v.id('messages'),
    parts: v.array(partValidator),
    streamId: v.string(),
    provider: v.string(),
    model: v.string(),
  },
  handler: async (ctx, args) => {
    const target = await ctx.db.get('messages', args.messageId)
    if (!target)
      throw new ConvexError('Message not found')
    if (target.role !== 'user')
      throw new ConvexError('Only a user message can be edited')

    // A reply in flight would otherwise finish against a transcript it was not generated from.
    assertNotStreaming(await ctx.db
      .query('messages')
      .withIndex('by_thread_and_timestamp', q => q.eq('threadId', target.threadId))
      .collect())

    // Not counted yet: clients refetch when the count grows, and nothing they can see changed.
    return await ctx.db.insert('messages', {
      threadId: target.threadId,
      role: 'assistant',
      parts: [],
      isStreaming: true,
      streamId: args.streamId,
      awaitingOutput: {
        edit: { messageId: target._id, parts: args.parts },
      },
      provider: args.provider,
      model: args.model,
      timestamp: Date.now(),
    })
  },
})

export const clearAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { deleted, remaining } = await deleteInBatches(ctx, 'messages', ctx.db.query('messages'))

    if (remaining)
      await ctx.scheduler.runAfter(0, internal.messages.clearAll, {})

    return { deleted, remaining }
  },
})

/**
 * Whether a streaming message has gone silent for long enough to be considered abandoned.
 *
 * Keyed on the *last activity*, not `timestamp`: the latter is the creation time and never
 * moves, so an earlier version killed healthy generations that simply ran longer than ten
 * minutes. Rows written before `lastActivityAt` existed carry none and fall back to `timestamp`.
 */
export function isStuckStream(
  message: { lastActivityAt?: number, timestamp: number },
  cutoff: number,
) {
  return (message.lastActivityAt ?? message.timestamp) <= cutoff
}

/**
 * The `lastActivityAt` to write alongside a save.
 *
 * Every save is progress, and the periodic one passes no `isStreaming` at all — so this must
 * not require it to be `true`, or the heartbeat never refreshes and the sweep falls back to
 * killing streams for their age. Only an explicit `false` (the stream ended) clears it.
 */
export function livenessFor(isStreaming: boolean | undefined, now = Date.now()) {
  return isStreaming === false
    ? undefined
    : now
}
