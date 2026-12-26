import type { ChatAttachment } from '@local/common/src/chat'
import type { Context, Next } from 'hono'
import type { Id } from '../../convex/_generated/dataModel'
import type { ActionCtx } from '../../convex/_generated/server'
import { attachmentTotalSizeError, CHAT_ATTACHMENT_LIMITS, CHAT_INPUT_LIMITS, isApiKeyText, isCustomProviderId, matchesAttachmentAccept, MAX_API_KEY_LENGTH } from '@local/common/src/chat'
import { ConvexError } from 'convex/values'
import { z } from 'zod'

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

    let blob: Blob | null
    try {
      blob = await ctx.storage.get(attachment.storageId as Id<'_storage'>)
    }
    catch {
      blob = null
    }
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
