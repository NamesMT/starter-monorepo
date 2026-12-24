import { MINUTE, RateLimiter } from '@convex-dev/rate-limiter'
import { ConvexError, v } from 'convex/values'
import { components } from './_generated/api'
import { internalMutation, mutation, query } from './_generated/server'

const rateLimiter = new RateLimiter(components.rateLimiter, {
  addTask: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 3,
  },
  // One bucket for all guests: nothing a guest sends can tell them apart reliably.
  addTaskAsGuest: {
    kind: 'token bucket',
    rate: 20,
    period: MINUTE,
    capacity: 10,
  },
})

const MAX_TASK_LENGTH = 200

export const get = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query('tasks').collect()
  },
})

/** Open to guests: it is a demo, and `crons.ts` empties the table every hour. */
export const add = mutation({
  args: {
    text: v.string(),
  },
  handler: async (ctx, args) => {
    const text = args.text.trim()
    if (!text)
      throw new ConvexError({ msg: 'A task needs some text' })
    if (text.length > MAX_TASK_LENGTH)
      throw new ConvexError({ msg: `A task can have at most ${MAX_TASK_LENGTH} characters` })

    const userIdentity = await ctx.auth.getUserIdentity()
    if (userIdentity)
      await rateLimiter.limit(ctx, 'addTask', { key: userIdentity.subject, throws: true })
    else
      await rateLimiter.limit(ctx, 'addTaskAsGuest', { throws: true })

    return await ctx.db.insert('tasks', { text })
  },
})

export const clearAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    const tasks = await ctx.db.query('tasks').collect()
    await Promise.all(tasks.map(task => ctx.db.delete('tasks', task._id)))
  },
})
