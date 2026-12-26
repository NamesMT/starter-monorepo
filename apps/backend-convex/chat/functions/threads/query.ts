import { ConvexError, v } from 'convex/values'
import { query } from '../../../convex/_generated/server'
import { assertThreadAccess, isViewKeyOf } from './utils'

// TODO: maybe allow threads sharing of a whole account or remove userId arg
export const listByUser = query({
  args: {
    userId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { userId } = args
    const userIdentity = await ctx.auth.getUserIdentity()

    if (!userId && !userIdentity)
      throw new ConvexError('This endpoint is only for authenticated users')

    if (userId && userId !== userIdentity?.subject)
      throw new ConvexError('You are not authorized to list threads of this user')

    return await ctx.db
      .query('threads')
      .withIndex('by_user_id_and_timestamp', q => q.eq('userId', userId ?? userIdentity?.subject))
      .order('desc')
      .collect()
      .then(threads => threads.map(t => ({ ...t, viewKey: undefined })))
  },
})

export const listBySessionId = query({
  args: {
    sessionId: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query('threads')
      .withIndex('by_session_id', q => q.eq('sessionId', args.sessionId))
      .order('desc')
      .collect()
      .then(threads => threads.map(t => ({ ...t, lockerKey: undefined, viewKey: undefined })))
  },
})

export const get = query({
  args: {
    // Not `v.id`, whose rejection of a malformed id is indistinguishable from a server fault.
    threadId: v.string(),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const threadId = ctx.db.normalizeId('threads', args.threadId)
    const thread = threadId && await ctx.db.get('threads', threadId)
    if (!thread)
      throw new ConvexError('Thread not found')

    await assertThreadAccess(ctx, { thread, lockerKey: args.lockerKey, isReading: true })

    return {
      ...thread,
      // Whoever has a share link gets this, and the session id would list the owner's other threads.
      sessionId: '',
      // One link must not lead to the other.
      viewKey: undefined,
      lockerKey: isViewKeyOf(thread, args.lockerKey)
        ? undefined
        : thread.lockerKey,
    }
  },
})
