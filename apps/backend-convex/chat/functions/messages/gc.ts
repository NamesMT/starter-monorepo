import type { FunctionReturnType } from 'convex/server'
import type { Id } from '../../../convex/_generated/dataModel'
import { v } from 'convex/values'
import { internal } from '../../../convex/_generated/api'
import { internalAction, internalMutation, internalQuery } from '../../../convex/_generated/server'

/**
 * How long a stored file is left alone before it can be reclaimed.
 *
 * A file is uploaded before the message that refers to it is stored, so a recent one may only look
 * unreferenced. Keeping a file a day longer costs little next to deleting one still needed.
 */
const ORPHAN_MIN_AGE_MS = 24 * 60 * 60 * 1000

/** How many files one mutation deletes, and how much one query reads, to stay inside Convex's limits. */
const BATCH_SIZE = 100
const PAGE_BYTES = 4 * 1024 * 1024

/** One page of the files stored before `until`, which must stay the same for all pages. */
export const listFiles = internalQuery({
  args: {
    until: v.number(),
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db.system
      .query('_storage')
      .withIndex('by_creation_time', q => q.lte('_creationTime', args.until))
      .paginate({ cursor: args.cursor, numItems: 1000 })

    return {
      ids: page.map(file => file._id),
      isDone,
      continueCursor,
    }
  },
})

/** The files one page of messages refers to. */
export const listReferencedFiles = internalQuery({
  args: {
    cursor: v.union(v.string(), v.null()),
  },
  handler: async (ctx, args) => {
    const { page, isDone, continueCursor } = await ctx.db
      .query('messages')
      .paginate({ cursor: args.cursor, numItems: 500, maximumBytesRead: PAGE_BYTES })

    return {
      ids: page.flatMap(message => (message.attachments ?? []).map(attachment => attachment.storageId)),
      isDone,
      continueCursor,
    }
  },
})

export const deleteFiles = internalMutation({
  args: {
    ids: v.array(v.id('_storage')),
  },
  handler: async (ctx, args) => {
    for (const id of args.ids)
      await ctx.storage.delete(id)
  },
})

/**
 * Reclaims stored files no message references any more.
 *
 * Deleting a thread or a message removes the database rows but not the blobs they pointed at,
 * and the daily demo cron wipes every thread and message. Without this sweep every attachment
 * ever uploaded would be orphaned permanently and still billed.
 *
 * An action, because one transaction cannot read a large `messages` table. The files are listed
 * first, so a message sent meanwhile is still seen by the pass over the messages.
 */
export const clearOrphanedAttachments = internalAction({
  args: {
    minAgeMs: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ deleted: number }> => {
    const until = Date.now() - (args.minAgeMs ?? ORPHAN_MIN_AGE_MS)
    const orphans = new Set<Id<'_storage'>>()
    for (let cursor: string | null = null, isDone = false; !isDone;) {
      const page: FunctionReturnType<typeof internal.messages.listFiles> = await ctx.runQuery(internal.messages.listFiles, { until, cursor })
      page.ids.forEach(id => orphans.add(id))
      cursor = page.continueCursor
      isDone = page.isDone
    }

    for (let cursor: string | null = null, isDone = !orphans.size; !isDone;) {
      const page: FunctionReturnType<typeof internal.messages.listReferencedFiles> = await ctx.runQuery(internal.messages.listReferencedFiles, { cursor })
      page.ids.forEach(id => orphans.delete(id))
      cursor = page.continueCursor
      isDone = page.isDone
    }

    const ids = [...orphans]
    for (let start = 0; start < ids.length; start += BATCH_SIZE) {
      await ctx.runMutation(internal.messages.deleteFiles, {
        ids: ids.slice(start, start + BATCH_SIZE),
      })
    }

    return { deleted: ids.length }
  },
})
