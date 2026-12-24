import type { GenericQueryCtx } from 'convex/server'
import type { Doc } from '../../../convex/_generated/dataModel'
import type { QueryCtx } from '../../../convex/_generated/server'
import { resolveMessageParts } from '../../utils/message'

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

export type MessageWithResolvedAttachments = Omit<Doc<'messages'>, 'attachments' | 'parts'> & {
  attachments?: ResolvedAttachment[]
  /** Always present, even for a row still holding the legacy `content` field. */
  parts: NonNullable<Doc<'messages'>['parts']>
}

/**
 * Resolves the Convex storage URL for every attachment on a message so clients can
 * render them without extra round-trips.
 */
export async function resolveMessageAttachments(ctx: GenericQueryCtx<any>, message: Doc<'messages'>): Promise<MessageWithResolvedAttachments> {
  const parts = resolveMessageParts(message)

  if (!message.attachments?.length)
    return { ...message, parts } as MessageWithResolvedAttachments

  const attachments = await Promise.all(message.attachments.map(async attachment => ({
    ...attachment,
    url: await ctx.storage.getUrl(attachment.storageId),
  })))

  return { ...message, parts, attachments }
}
