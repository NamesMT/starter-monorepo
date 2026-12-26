import type { ChatAttachment, ChatPart, PersonalContext } from '@local/common/src/chat'
import type { FilePart, ModelMessage, UIMessage } from 'ai'
import type { Doc } from '../../convex/_generated/dataModel'
import { appendTextPart } from '@local/common/src/chat'
import { convertToModelMessages } from 'ai'

/**
 * A value that cannot break out of its quoted `MM` line.
 *
 * Every header field is one `Key: "value"` line, so a newline or quote in a nickname could
 * forge the fields below it — a client could write its own `UID` and claim any author. Values
 * are collapsed to one line and stripped of quotes.
 */
function headerValue(value: string) {
  // Strip quotes and collapse any newline so the value stays inside one `Key: "value"` line.
  return value.replace(/["\r\n]+/g, ' ').trim()
}

/**
 * Tells the authors of a thread apart, without giving the provider an account id or a way to link
 * the threads of one person. The same on every turn, so that prompts stay cacheable.
 */
async function authorId({ threadId, context }: Pick<Doc<'messages'>, 'threadId' | 'context'>) {
  if (!context?.uid || context.uid === 'N/A')
    return context?.uid

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${threadId}/${context.uid}`))
  return Array.from(new Uint8Array(digest, 0, 6), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** The `MM` header the system prompt documents, so the model can attribute each message. */
export async function buildMetadataHeader(message: Pick<Doc<'messages'>, '_id' | 'threadId' | 'role' | 'provider' | 'model' | 'isStreaming' | 'context'>) {
  const lines = [`<!-- MM START`, `MID: "${headerValue(message._id)}"`]

  if (message.role === 'user') {
    if (message.context?.from)
      lines.push(`Nickname: "${headerValue(message.context.from)}"`)

    const uid = await authorId(message)
    if (uid)
      lines.push(`UID: "${uid}"`)
  }
  else {
    lines.push(`From: "${headerValue(message.provider)}/${headerValue(message.model)}"`)
    if (message.isStreaming)
      lines.push(`This message is still streaming, content is not finalized`)
  }

  lines.push(`MM END -->`, '')

  return lines.join('\n')
}

/** The bytes of the files that go into a prompt. By attachment, as several messages can have the same stored file. */
export type PromptFiles = ReadonlyMap<ChatAttachment, Uint8Array>

/** Tells the model of a file that it does not get. */
function missingFileNote({ name, type }: ChatAttachment) {
  const value = (text: string) => headerValue(text).replaceAll('[', '(').replaceAll(']', ')')
  return `[attached file: ${value(name)}, ${value(type)}, not included]`
}

/**
 * Rebuilds a stored message as a UI message, prefixing the `MM` metadata header onto its
 * first text part. Its attachments follow, or a note for each that is not in `files`.
 *
 * Tool calls keep their position relative to text and reasoning, which is what lets
 * `convertToModelMessages` pair each call with its own result.
 */
export function toUiMessage(message: Doc<'messages'>, header?: string, files: PromptFiles = new Map()): UIMessage {
  // Stored parts mirror the SDK's on purpose; the two must stay in step.
  const parts = message.parts.map(part => ({ ...part })) as UIMessage['parts']
  const attachments = message.attachments ?? []

  // In the text itself, as not every endpoint takes a message of several parts.
  const notes = attachments.filter(attachment => !files.has(attachment)).map(missingFileNote)
  if (notes.length)
    appendTextPart(parts as ChatPart[], `\n\n${notes.join('\n')}`)

  if (header) {
    const firstText = parts.findIndex(part => part.type === 'text')

    if (firstText === -1)
      parts.unshift({ type: 'text', text: header })
    else
      parts[firstText] = { type: 'text', text: `${header}\n${(parts[firstText] as { text: string }).text}` }
  }

  for (const attachment of attachments) {
    const data = files.get(attachment)
    if (data) {
      parts.push({
        type: 'data-file',
        data: { type: 'file', data, mediaType: attachment.type } satisfies FilePart,
      })
    }
  }

  return { id: message._id, role: message.role, parts }
}

/** Whether this is a reply that failed before it said anything. The error itself is never sent to a model. */
export function hasOnlyError({ error, parts }: Pick<Doc<'messages'>, 'error' | 'parts'>) {
  return !!error && !parts.some(part => part.type === 'dynamic-tool' || (part.type === 'text' && part.text))
}

/**
 * Builds the model prompt from stored messages.
 *
 * Uses the SDK's own converter rather than hand-rolling the mapping: it owns the
 * tool-call/tool-result pairing rules, and a call that never produced a result is dropped
 * by `ignoreIncompleteToolCalls` instead of being sent as invalid input.
 *
 * A reply that has only an error leaves a placeholder: some servers refuse two user messages in a row.
 */
export async function buildModelMessages(messages: readonly Doc<'messages'>[], files?: PromptFiles): Promise<ModelMessage[]> {
  const uiMessages = await Promise.all(messages.map(async message => toUiMessage(
    hasOnlyError(message)
      ? {
          ...message,
          parts: [
            { type: 'text', text: '[no reply]' },
          ],
        }
      : message,
    await buildMetadataHeader(message),
    files,
  )))

  return await convertToModelMessages(uiMessages, {
    ignoreIncompleteToolCalls: true,
    convertDataPart: part => part.data as FilePart,
  })
}

export function buildSystemPrompt(
  { model, modelSettings }: { model: string, modelSettings?: { traits?: string } },
  personalContext?: PersonalContext,
) {
  const aboutYou = personalContext?.aboutYou?.trim()
  const customInstructions = personalContext?.customInstructions?.trim()
  const traits = modelSettings?.traits?.trim()

  return [
    `You are "${model}", a distinct AI assistant in a multi-model, multi-user chat room.`,
    `Key rules:`,
    `1. Treat the latest user message as directed specifically to you`,
    `2. Previous messages contexts (if present), will have a \`MM\` (Message Metadata) header (automatically added to all messages), which contains metadata info of each message, for example: \`MID\` (Message ID), \`UID\` (tells the authors in this chat apart), \`AID\` (Agent ID), \`Nickname\` (the user's preferred nickname).`,
    `3. The \`MM\` header contains metadata only for context - you are not required to respond to it`,
    `4. IMPORTANT: NEVER respond / add / include the \`MM\` header yourself, it will be automatically added later.`,
    `5. Other models in the chat will have their own identities and responses will be clearly attributed`,
    `6. Maintain your own personality and knowledge base in all interactions`,
    ...(traits
      ? [
          ``,
          `Your persona and traits (this defines how you should behave):`,
          traits,
        ]
      : []),
    ...(aboutYou
      ? [
          ``,
          `About the user you are talking to:`,
          aboutYou,
        ]
      : []),
    ...(customInstructions
      ? [
          ``,
          `The user asked you to always follow these personal instructions:`,
          customInstructions,
        ]
      : []),
  ].join('\n')
}
