import type { GenericQueryCtx } from 'convex/server'
import type { Doc } from '../../../convex/_generated/dataModel'
import type { QueryCtx } from '../../../convex/_generated/server'

/** How many messages a thread shows: all but the hidden reply of a pending edit. */
export async function countMessages(ctx: QueryCtx, thread: Doc<'threads'>) {
  if (thread.messageCount !== undefined)
    return thread.messageCount

  const messages = await ctx.db
    .query('messages')
    .withIndex('by_thread_and_timestamp', q => q.eq('threadId', thread._id))
    .collect()
  return messages.filter(message => !message.awaitingOutput?.edit).length
}

/**
 * An attachment as sent to clients: persisted metadata plus a resolved, directly
 * usable URL (or `null` if the underlying file has been removed).
 */
export type ResolvedAttachment = NonNullable<Doc<'messages'>['attachments']>[number] & {
  url: string | null
}

export type ClientMessage = Omit<Doc<'messages'>, 'attachments'> & {
  attachments?: ResolvedAttachment[]
}

/**
 * A message as everyone with access to its thread may see it, so without its author's account id.
 * The URLs of attachments are resolved, so clients can render them without extra round-trips.
 */
export async function toClientMessage(ctx: GenericQueryCtx<any>, { attachments, ...message }: Doc<'messages'>): Promise<ClientMessage> {
  return {
    ...message,
    ...(message.context && {
      context: { from: message.context.from },
    }),
    ...(attachments && {
      attachments: await Promise.all(attachments.map(async attachment => ({
        ...attachment,
        url: await ctx.storage.getUrl(attachment.storageId),
      }))),
    }),
  }
}
