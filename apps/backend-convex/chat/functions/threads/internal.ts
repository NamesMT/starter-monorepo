import { clearUndefined } from '@namesmt/utils'
import { ConvexError, v } from 'convex/values'
import { internal } from '../../../convex/_generated/api'
import { internalMutation, internalQuery } from '../../../convex/_generated/server'
import { deleteInBatches } from '../shared/batch-delete'
import { assertThreadAccess } from './utils'

/** The thread, if the caller may write in it. For actions, as `get` is also for those who only read. */
export const getForWriting = internalQuery({
  args: {
    // As in `get`
    threadId: v.string(),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const threadId = ctx.db.normalizeId('threads', args.threadId)
    const thread = threadId && await ctx.db.get('threads', threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey })
    return thread
  },
})

export const updateThreadInfo = internalMutation({
  args: {
    threadId: v.id('threads'),
    /** Generated: it does not replace one set by hand. */
    title: v.optional(v.string()),
    timestamp: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const thread = await ctx.db.get('threads', args.threadId)
    if (!thread)
      throw new Error('Thread not found')

    await ctx.db.patch('threads', args.threadId, {
      ...clearUndefined({
        title: thread.isRenamed
          ? undefined
          : args.title,
        timestamp: args.timestamp,
      }),
    })
  },
})

export const clearAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const { deleted, remaining } = await deleteInBatches(ctx, 'threads', ctx.db.query('threads'))

    if (remaining)
      await ctx.scheduler.runAfter(0, internal.threads.clearAll, {})

    return { deleted, remaining }
  },
})

/**
 * Finishes a deletion that ran out of transaction budget. It skips the client's access check on
 * purpose: the original call already passed it, and a thread that is half-gone cannot be left so.
 */
export const finishDelete = internalMutation({
  args: {
    threadId: v.id('threads'),
  },
  handler: async (ctx, args) => {
    const { deleted, remaining } = await deleteInBatches(
      ctx,
      'messages',
      ctx.db.query('messages')
        .withIndex('by_thread_and_timestamp', q => q.eq('threadId', args.threadId)),
    )

    if (remaining) {
      await ctx.scheduler.runAfter(0, internal.threads.finishDelete, args)
      return { deleted, remaining }
    }

    // The thread may already be gone if this is a retried pass.
    if (await ctx.db.get('threads', args.threadId))
      await ctx.db.delete('threads', args.threadId)

    return { deleted, remaining: 0 }
  },
})
