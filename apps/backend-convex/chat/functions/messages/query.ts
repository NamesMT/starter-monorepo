import { ConvexError, v } from 'convex/values'
import { query } from '../../../convex/_generated/server'
import { singleShardCounter } from '../../utils/counters'
import { assertThreadAccess } from '../threads/utils'
import { resolveMessageAttachments } from './utils'

export const listByThread = query({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get(args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })

    const messages = await ctx.db
      .query('messages')
      .withIndex('by_thread_and_timestamp', q => q.eq('threadId', args.threadId))
      .order('asc')
      .collect()

    return await Promise.all(messages
      .filter(message => !message.awaitingOutput?.edit)
      .map(message => resolveMessageAttachments(ctx, message)))
  },
})

export const countByThread = query({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get(args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })

    return await singleShardCounter.count(ctx, `messages-in-thread_${args.threadId}`)
  },
})

/**
 * The id of the thread's last visible message. Subscribed to beside the count, which stays the same
 * when an edit replaces as many messages as it adds: its reply is always a new last message.
 */
export const latestIdByThread = query({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get(args.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })

    // Two, because the last one can be the hidden reply of a pending edit, and there is only one.
    const last = await ctx.db
      .query('messages')
      .withIndex('by_thread_and_timestamp', q => q.eq('threadId', args.threadId))
      .order('desc')
      .take(2)

    return last.find(message => !message.awaitingOutput?.edit)?._id ?? null
  },
})

export const get = query({
  args: {
    messageId: v.id('messages'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId)
    if (!message)
      throw new ConvexError('Message not found')

    const thread = await ctx.db.get(message.threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })

    return await resolveMessageAttachments(ctx, message)
  },
})
