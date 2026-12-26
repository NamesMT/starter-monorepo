import type { Id } from '../../../convex/_generated/dataModel'
import type { MutationCtx } from '../../../convex/_generated/server'
import { ConvexError, v } from 'convex/values'
import { internal } from '../../../convex/_generated/api'
import { mutation } from '../../../convex/_generated/server'
import { generateLockerKey, generateViewKey } from '../../utils/locker-key'
import { rateLimiter } from '../../utils/rate-limiter'
import { deleteInBatches } from '../shared/batch-delete'
import { assertThreadAccess, assertThreadOwner, canRotateAnonymousLockerKey } from './utils'

/** In characters. The first message is the first title, however long it is. */
const MAX_TITLE_LENGTH = 200

/** By code point: half an emoji cannot be stored. */
function shortenTitle(title: string) {
  return Array.from(title).slice(0, MAX_TITLE_LENGTH).join('')
}

export const create = mutation({
  args: {
    title: v.string(),
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = (await ctx.auth.getUserIdentity())?.subject
    if (userId)
      await rateLimiter.limit(ctx, 'createThread', { key: userId, throws: true })
    else
      await rateLimiter.limit(ctx, 'createThreadAsGuest', { throws: true })

    // A guest's key is this thread's only credential. A signed-in thread needs none until it is shared.
    const lockerKey = userId
      ? undefined
      : generateLockerKey()

    const threadId = await ctx.db.insert('threads', {
      sessionId: args.sessionId,
      title: shortenTitle(args.title),
      timestamp: Date.now(),
      lockerKey,
      userId,
      messageCount: 0,
    })

    return { threadId, lockerKey }
  },
})

export const del = mutation({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get('threads', args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    // Only allow thread to be deleted via lockerKey if its anonymous
    if (thread.userId && args.lockerKey)
      throw new ConvexError(`"lockerKey" is not allowed to use to delete a thread that is assigned to a user`)

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })

    // Messages first, thread last: the other order can leave messages pointing at a missing
    // thread, which then throws "Thread not found" forever.
    const { deleted, remaining } = await deleteInBatches(
      ctx,
      'messages',
      ctx.db.query('messages')
        // Use this index because its likely to be cached
        .withIndex('by_thread_and_timestamp', q => q.eq('threadId', args.threadId)),
    )

    if (remaining) {
      await ctx.scheduler.runAfter(0, internal.threads.finishDelete, { threadId: args.threadId })
      return { deleted, remaining }
    }

    await ctx.db.delete('threads', args.threadId)
    return { deleted, remaining: 0 }
  },
})

export const branchThreadFromMessage = mutation({
  args: {
    messageId: v.id('messages'),
    sessionId: v.string(),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userIdentity = await ctx.auth.getUserIdentity()

    await rateLimiter.limit(ctx, 'branchThread', { key: userIdentity?.subject ?? args.lockerKey, throws: true })
    // A guest's branch comes with a key of its own, like any new thread.
    if (!userIdentity)
      await rateLimiter.limit(ctx, 'createThreadAsGuest', { throws: true })

    const message = await ctx.db.get('messages', args.messageId)
    if (!message)
      throw new ConvexError('Message not found')

    const thread = await ctx.db.get('threads', message.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, {
      thread,
      lockerKey: args.lockerKey,
      userIdentity,
      isReading: true,
    })

    const messages = (await ctx.db.query('messages')
      .withIndex('by_thread_and_timestamp', q => q.eq('threadId', thread._id).lte('timestamp', message.timestamp))
      .collect()).filter(m => !m.awaitingOutput?.edit)

    // Never the source's key: sharing the branch would then share the source too.
    const lockerKey = userIdentity
      ? undefined
      : generateLockerKey()

    const newThreadId = await ctx.db.insert('threads', {
      sessionId: args.sessionId,
      title: thread.title,
      timestamp: Date.now(),
      lockerKey,
      userId: userIdentity?.subject,
      parentThread: thread._id,
      messageCount: messages.length,
    })

    await Promise.all(messages.map(async (m) => {
      await ctx.db.insert('messages', {
        ...{ ...m, _id: undefined, _creationTime: undefined },
        // The copy belongs to no stream, even when the original is still being written.
        isStreaming: false,
        streamId: undefined,
        stoppedStreamId: undefined,
        cancelRequested: undefined,
        lastActivityAt: undefined,
        awaitingOutput: undefined,
        threadId: newThreadId,
      })
    }))

    return { threadId: newThreadId, lockerKey }
  },
})

/** Returns the title as it was stored. */
export const rename = mutation({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
    title: v.string(),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get('threads', args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })
    assertThreadOwner(thread, { userIdentity: await ctx.auth.getUserIdentity(), lockerKey: args.lockerKey })

    const title = shortenTitle(args.title.trim())
    if (!title)
      throw new ConvexError('The title is empty')

    await ctx.db.patch('threads', args.threadId, { title, isRenamed: true })
    return title
  },
})

export const freeze = mutation({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get('threads', args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })
    assertThreadOwner(thread, { userIdentity: await ctx.auth.getUserIdentity(), lockerKey: args.lockerKey })

    await ctx.db.patch('threads', args.threadId, {
      frozen: true,
    })
  },
})

export const unfreeze = mutation({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get('threads', args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })
    assertThreadOwner(thread, { userIdentity: await ctx.auth.getUserIdentity(), lockerKey: args.lockerKey })

    await ctx.db.patch('threads', args.threadId, {
      frozen: undefined,
    })
  },
})

export const migrateToUser = mutation({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userIdentity = await ctx.auth.getUserIdentity()
    if (!userIdentity)
      throw new ConvexError('Not authenticated')

    const thread = await ctx.db.get('threads', args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')
    if (thread.userId)
      throw new ConvexError('Thread already have an owner')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })

    await ctx.db.patch('threads', args.threadId, {
      userId: userIdentity.subject,
    })
  },
})

/** The thread, if the caller may change who can open it. */
async function getShareableThread(ctx: MutationCtx, { threadId, currentLockerKey }: { threadId: Id<'threads'>, currentLockerKey?: string }) {
  const thread = await ctx.db.get('threads', threadId)
  if (!thread)
    throw new ConvexError('Thread not found')

  const userIdentity = await ctx.auth.getUserIdentity()

  // A claimed thread is owned by its user: an owner may set the first share key, and a
  // key holder may not take it over. Only the anonymous case falls through to key proof.
  if (thread.userId) {
    if (thread.userId !== userIdentity?.subject)
      throw new ConvexError('Only the thread owner can change its share key')
  }
  else if (!canRotateAnonymousLockerKey(thread, currentLockerKey)) {
    throw new ConvexError('You are not authorized to change this thread\'s share key')
  }
  return thread
}

const shareArgs = {
  threadId: v.id('threads'),
  /**
   * The thread's current key, when the caller is not signed in.
   *
   * A guest has no identity to prove ownership with, so holding the key is the only proof
   * available — and for an anonymous thread the holder of the key already has every other
   * right over it, rotation included.
   */
  currentLockerKey: v.optional(v.string()),
}

export const setLockerKey = mutation({
  args: shareArgs,
  handler: async (ctx, args) => {
    const thread = await getShareableThread(ctx, args)
    const lockerKey = generateLockerKey()

    await ctx.db.patch('threads', thread._id, {
      lockerKey,
      // Whoever had the old key while the thread was a guest's could have made this one.
      viewKey: undefined,
    })

    return { lockerKey }
  },
})

/** The key of the link that only lets others read, made when there is none. */
export const getViewKey = mutation({
  args: {
    ...shareArgs,
    /** Makes a new one, so the earlier link stops working. */
    isNew: v.optional(v.boolean()),
  },
  handler: async (ctx, { isNew, ...args }) => {
    const thread = await getShareableThread(ctx, args)
    if (thread.viewKey && !isNew)
      return { viewKey: thread.viewKey }

    const viewKey = generateViewKey()
    await ctx.db.patch('threads', thread._id, { viewKey })
    return { viewKey }
  },
})
