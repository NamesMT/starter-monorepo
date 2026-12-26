import type { ChatAttachment } from '@local/common/src/chat'
import type { Context, Next } from 'hono'
import type { Doc, Id } from '../../convex/_generated/dataModel'
import type { ActionCtx } from '../../convex/_generated/server'
import type { PromptFiles } from '../utils/message'
import { attachmentTotalSizeError, CHAT_ATTACHMENT_LIMITS, CHAT_INPUT_LIMITS, isApiKeyText, isCustomProviderId, matchesAttachmentAccept, MAX_API_KEY_LENGTH, THINKING_LEVELS } from '@local/common/src/chat'
import { ConvexError } from 'convex/values'
import { z } from 'zod'
import { hasOnlyError } from '../utils/message'

/** Bounded, because it ends up in the prompt. */
const contextText = z.string().max(CHAT_INPUT_LIMITS.maxContextLength).optional()

/** What an HTTP header takes: an error about any other character would quote the whole key. */
const apiKeySchema = z.string().trim().max(MAX_API_KEY_LENGTH).refine(isApiKeyText, 'This is not an API key')

/** A file the client uploaded to a URL from `api.files.generateUploadUrl`. */
const attachmentReferenceSchema = z.object({
  storageId: z.string(),
  name: z.string(),
  type: z.string(),
  size: z.number(),
})

/** The endpoint of a `custom:` provider; ignored for the others, whose keys must only go to them. */
const customProviderSchema = z.object({
  type: z.enum(['openai', 'anthropic']),
  baseURL: z.string().max(500),
})

/** The JSON body of `POST /api/chat/keys/seal`. */
export const sealRequestSchema = z.object({
  provider: z.string().max(100),
  custom: customProviderSchema.optional(),
  apiKey: apiKeySchema.min(1),
  remember: z.boolean(),
}).refine(
  ({ provider, custom }) => !isCustomProviderId(provider) || custom,
  'A custom provider needs its address',
)

/** The JSON body of `POST /api/chat/stream`. */
export const chatRequestSchema = z.object({
  threadId: z.string(),
  lockerKey: z.string().optional(),
  provider: z.string(),
  model: z.string(),
  apiKey: apiKeySchema.optional(),
  /** Instead of `apiKey`: what `POST /api/chat/keys/seal` answered. */
  sealedKey: z.string().max(8192).optional(),
  custom: customProviderSchema.optional(),
  content: z.string().max(CHAT_INPUT_LIMITS.maxContentLength).optional(),
  attachments: z.array(attachmentReferenceSchema).default([]),
  /** The files the user says the model takes; empty means none. Ignored for hosted models. */
  attachmentAccept: z.array(z.string()).default([]),
  modelOptions: z.object({
    temperature: z.number().min(0).max(2).optional(),
    topP: z.number().min(0).max(1).optional(),
    maxOutputTokens: z.number().int().positive().max(CHAT_INPUT_LIMITS.maxOutputTokens).optional(),
    traits: contextText,
    tools: z.boolean().optional(),
    thinking: z.enum(THINKING_LEVELS).optional(),
  }).default({}),
  personalContext: z.object({
    aboutYou: contextText,
    customInstructions: contextText,
  }).default({}),
  /** Only a nickname: the author's id is the server's to say. */
  context: z.object({ from: contextText }).default({}),
  streamId: z.string().optional(),
  /** Assistant message to regenerate in place, dropping the reply it currently holds. */
  regenerateMessageId: z.string().optional(),
  /** User message to rewrite. The replies that followed it are dropped, since they answered the old text. */
  editMessageId: z.string().optional(),
}).refine(
  data => data.content !== undefined
    || data.attachments.length > 0
    || data.regenerateMessageId !== undefined
    || data.editMessageId !== undefined,
  `Either 'content', 'attachments', 'regenerateMessageId' or 'editMessageId' must be provided.`,
)

export type ChatRequest = z.output<typeof chatRequestSchema>

/**
 * DELETE IN THE NEXT RELEASE, with its use in `chat.ts` and its test: turns the form that tabs opened
 * before the JSON body still send into that body.
 */
export async function acceptLegacyForm(c: Context, next: Next) {
  if (c.req.header('content-type')?.startsWith('multipart/form-data')) {
    const body: Record<string, unknown> = Object.fromEntries(await c.req.raw.formData())
    for (const key of [
      'attachments',
      'attachmentAccept',
      'modelOptions',
      'personalContext',
      'context',
    ]) {
      if (body[key])
        body[key] = JSON.parse(String(body[key]))
    }
    c.req.raw = new Request(c.req.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
  await next()
}

export interface ResolvedAttachment {
  meta: Omit<ChatAttachment, 'storageId'> & { storageId: Id<'_storage'> }
  data: Uint8Array
}

/** A stored file, or null when it is gone. */
async function getStoredFile(ctx: ActionCtx, storageId: string) {
  try {
    return await ctx.storage.get(storageId as Id<'_storage'>)
  }
  catch {
    return null
  }
}

/**
 * Validates the client-provided attachment references against the actual stored
 * blobs and the model capabilities, returning the bytes for the model call.
 *
 * The server never trusts the client-declared size/type: those are re-derived from
 * the stored blob so a client cannot smuggle an oversized file past the limits.
 */
export async function resolveAttachments(
  ctx: ActionCtx,
  attachments: ChatRequest['attachments'],
  accept: readonly string[],
): Promise<ResolvedAttachment[]> {
  if (!attachments.length)
    return []

  if (attachments.length > CHAT_ATTACHMENT_LIMITS.maxCount)
    throw new ConvexError(`Too many attachments (max ${CHAT_ATTACHMENT_LIMITS.maxCount})`)

  const seenStorageIds = new Set<string>()
  const resolved: ResolvedAttachment[] = []
  let totalSize = 0

  for (const attachment of attachments) {
    if (seenStorageIds.has(attachment.storageId))
      throw new ConvexError('Duplicate attachment')
    seenStorageIds.add(attachment.storageId)

    const blob = await getStoredFile(ctx, attachment.storageId)
    if (!blob)
      throw new ConvexError(`Attachment "${attachment.name}" was not found or has expired`)

    if (blob.size > CHAT_ATTACHMENT_LIMITS.maxFileSize)
      throw new ConvexError(`Attachment "${attachment.name}" exceeds the ${Math.round(CHAT_ATTACHMENT_LIMITS.maxFileSize / 1024 / 1024)} MiB limit`)

    totalSize += blob.size
    const totalSizeError = attachmentTotalSizeError(totalSize)
    if (totalSizeError)
      throw new ConvexError(totalSizeError)

    const type = blob.type || attachment.type || 'application/octet-stream'
    if (!matchesAttachmentAccept(type, attachment.name, accept))
      throw new ConvexError(`Model does not support the type of attachment "${attachment.name}" (${type})`)

    resolved.push({
      meta: {
        storageId: attachment.storageId as Id<'_storage'>,
        name: attachment.name,
        type,
        size: blob.size,
      },
      data: new Uint8Array(await blob.arrayBuffer()),
    })
  }

  return resolved
}

/**
 * The files of these messages that a prompt can have: newest first, of the accepted types, and
 * together no more than one message can have, as all are in memory at once.
 *
 * The first file that is too much ends it. A smaller, older one could still fit, but a later file
 * would push it out again, and each such change makes the provider's cached prompt useless.
 *
 * Files of a question that the provider refused, and older ones, are left out: they were all in that
 * prompt, and any of them could make it refuse every later one too.
 */
export async function loadPromptFiles(
  ctx: ActionCtx,
  messages: readonly Doc<'messages'>[],
  accept: readonly string[],
  loaded: readonly ResolvedAttachment[] = [],
): Promise<PromptFiles> {
  const files = new Map<ChatAttachment, Uint8Array>()
  let totalSize = 0

  const lastRefused = messages.findLastIndex(message => message.error?.code === 'refused' && hasOnlyError(message))
  const newestFirst = messages.slice(lastRefused + 1).flatMap(({ attachments }) => attachments ?? []).reverse()
  for (const attachment of newestFirst) {
    const { storageId, name, type, size } = attachment
    if (!matchesAttachmentAccept(type, name, accept))
      continue

    totalSize += size
    if (attachmentTotalSizeError(totalSize))
      break

    // One at a time, so that memory never holds two copies of all.
    const known = loaded.find(({ meta }) => meta.storageId === storageId)
    const blob = known
      ? undefined
      : await getStoredFile(ctx, storageId)
    if (known || blob)
      files.set(attachment, known?.data ?? new Uint8Array(await blob!.arrayBuffer()))
  }

  return files
}
