import type { AgentObject, AgentsSettings, ChatAttachment, CommonModelSettings, HostedProvider, PersonalContext } from '@local/common/src/chat'
import type { UIMessage } from 'ai'
import type { Doc, Id } from 'backend-convex/convex/_generated/dataModel'
import { createContext } from 'reka-ui'

export interface ChatContext {
  threads: Ref<Doc<'threads'>[]>
  threadsKeyed: ComputedRef<Record<Doc<'threads'>['_id'], Doc<'threads'>>>
  pinnedThreadIds: Ref<string[]>
  activeThread: ComputedRef<Doc<'threads'> | undefined>

  hostedProvider: ComputedRef<HostedProvider>
  agentsSettings: Ref<AgentsSettings>
  /**
   * The resolved active agent
   */
  activeAgent: ComputedRef<AgentObject>

  insaneUI: Ref<boolean>
  // Interface soft render key
  interfaceSRK: Ref<number>
}
export const [useChatContext, provideChatContext] = createContext<ChatContext>('chat/root')

export function displayActiveAgent(agent: AgentObject) {
  if (agent.provider === 'hosted')
    return `H/${agent.model}`
  else
    return `${agent.provider}/${agent.model}`
}

/**
 * The agent for a provider/model pair, with that provider's own key.
 *
 * Regenerating calls the provider that wrote the reply, not the selected one, so the key has to be
 * looked up by the pair being called.
 */
export function resolveAgent(
  { provider, model }: Pick<AgentObject, 'provider' | 'model'>,
  agentsSettings: AgentsSettings,
  hostedProvider: HostedProvider,
): AgentObject {
  if (provider === 'hosted')
    return { provider, model, modelSettings: hostedProvider.models[model] }

  const settings = agentsSettings.providers[provider]
  return {
    provider,
    model,
    modelSettings: settings?.models[model],
    apiKey: settings?.apiKey,
  }
}

/** Whether the agent can be called at all; mirrors the server's bring-your-own-key rule. */
export function isMissingApiKey({ provider, apiKey }: AgentObject) {
  return provider !== 'hosted' && !apiKey?.trim()
}

/** The stored messages in a list. A live reply is left out: an edit's stays hidden on the server until it has output. */
export function settledIds(local: readonly CustomMessage[]) {
  return new Set(local.filter(message => message._id && !message.isStreaming).map(message => message._id as string))
}

/**
 * Local messages minus those the server no longer has. Only messages already listed when the fetch
 * began (`listed`) can be judged by its answer; anything newer may have been stored since.
 */
export function withoutMissing(local: CustomMessage[], stored: readonly { _id: string }[], listed: ReadonlySet<string>) {
  const ids = new Set(stored.map(message => message._id))
  return local.filter(message => !listed.has(message._id) || ids.has(message._id))
}

/**
 * Gives a turn sent from here the ids of its stored rows when a fetch sees them before the stream
 * reports them, so they are not listed twice. The question is stored right before its reply.
 */
export function adoptStoredTurn(local: CustomMessage[], stored: readonly Pick<Doc<'messages'>, '_id' | 'role' | 'streamId'>[]) {
  for (const [index, reply] of stored.entries()) {
    const localIndex = local.findIndex(message => !message._id && message.streamId && message.streamId === reply.streamId)
    if (localIndex === -1)
      continue

    local[localIndex]!._id = reply._id
    const question = local[localIndex - 1]
    const storedQuestion = stored[index - 1]
    if (question && !question._id && question.role === 'user' && storedQuestion?.role === 'user')
      question._id = storedQuestion._id
  }
}

/** The readable part of an error response from the chat endpoint. */
export function chatErrorMessage(body: string): string {
  try {
    const { message, error } = JSON.parse(body)
    if (message)
      return message

    // The request validator answers with its issues serialized into `error.message`.
    const [issue] = JSON.parse(error.message)
    return [
      issue.path.join('.'),
      issue.message,
    ].filter(Boolean).join(': ')
  }
  catch {
    return body
  }
}

/** The composer text after a refused message returns to it, ahead of anything typed meanwhile. */
export function restoreDraft(refused: string, current: string) {
  return [refused, current].filter(Boolean).join('\n')
}

export function useThreadIdRef() {
  // For [...all] routing the value is an array
  return useRouteParams<string>('all', undefined, {
    transform: {
      get: s => Array.isArray(s)
        ? s[0]
        : s,
    },
  })
}

/**
 * The `sendMessage` query is watched by `ChatInterface` to submit the message.
 */
export function newThreadAndSubmit(content: string) {
  navigateTo({
    path: '/chat',
    query: { sendMessage: content },
  })
}

export interface PostChatStreamArgs {
  threadId: Id<'threads'>
  provider: string
  model: string
  apiKey?: string
  content?: string
  attachments?: ChatAttachment[]
  /**
   * The per-model attachment accept list, forwarded so the server can enforce the same
   * capabilities the user configured for a BYOK model.
   */
  attachmentAccept?: string[]
  /** The selected model's settings, forwarded as the generation profile + traits. */
  modelSettings?: CommonModelSettings
  /** Personal context about the user, injected into the system prompt. */
  personalContext?: PersonalContext
  streamId?: string
  resumeStreamId?: string
  /** Assistant message to regenerate in place. */
  regenerateMessageId?: string
  /** User message to rewrite, replacing it and the replies that followed it. */
  editMessageId?: string
  abortController?: AbortController
}
/**
 * The multipart body for a chat turn. Split out from the request so it is testable without a
 * Nuxt instance — the caller supplies the nickname and key it looked up.
 *
 * Fields are listed explicitly rather than iterated: callers spread an `AgentObject` in, which
 * also carries `modelSettings`, and `String()`-ing that posts "[object Object]".
 */
export function buildChatStreamForm(
  args: PostChatStreamArgs,
  { nickname, lockerKey }: { nickname: string, lockerKey?: string },
) {
  const formData = new FormData()

  const textFields = [
    'threadId',
    'provider',
    'model',
    'apiKey',
    'content',
    'streamId',
    'resumeStreamId',
    'regenerateMessageId',
    'editMessageId',
  ] as const satisfies ReadonlyArray<keyof PostChatStreamArgs>
  for (const key of textFields) {
    const value = args[key]
    if (value !== undefined)
      formData.append(key, String(value))
  }

  if (args.attachments?.length)
    formData.append('attachments', JSON.stringify(args.attachments))

  if (args.attachmentAccept?.length)
    formData.append('attachmentAccept', JSON.stringify(args.attachmentAccept))

  if (args.modelSettings) {
    const { temperature, topP, maxOutputTokens, traits, tools } = args.modelSettings
    formData.append('modelOptions', JSON.stringify({
      temperature,
      topP,
      maxOutputTokens,
      traits,
      tools,
    }))
  }

  if (args.personalContext)
    formData.append('personalContext', JSON.stringify(args.personalContext))

  formData.append('context', JSON.stringify({ from: nickname }))
  formData.append('lockerKey', lockerKey ?? '')

  return formData
}

export async function postChatStream(args: PostChatStreamArgs) {
  const {
    abortController = new AbortController(),
  } = args

  const { convexApiUrl } = useRuntimeConfig().public
  const { $auth } = useNuxtApp()

  const formData = buildChatStreamForm(args, {
    nickname: getChatNickname(),
    lockerKey: getLockerKey(args.threadId),
  })

  const response = await fetch(`${convexApiUrl}/api/chat/stream`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${$auth.token}`,
    },
    body: formData,
    signal: abortController.signal,
  })

  return { response, abortController }
}

export interface UploadChatAttachmentArgs {
  uploadUrl: string
  file: File
  onProgress?: (percent: number) => void
  signal?: AbortSignal
}

/**
 * Uploads a file to a Convex file storage upload URL.
 *
 * Uses `XMLHttpRequest` instead of `fetch` because only XHR exposes upload progress
 * events, which the attachment UI needs.
 */
export function uploadChatAttachment({ uploadUrl, file, onProgress, signal }: UploadChatAttachmentArgs) {
  return new Promise<ChatAttachment>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', uploadUrl, true)
    xhr.responseType = 'json'
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')

    const onAbort = () => xhr.abort()
    signal?.addEventListener('abort', onAbort, { once: true })

    const cleanup = () => signal?.removeEventListener('abort', onAbort)

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable)
        onProgress?.(Math.round((event.loaded / event.total) * 100))
    })

    xhr.addEventListener('load', () => {
      cleanup()
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Upload failed with status ${xhr.status}`))
        return
      }

      const storageId = (xhr.response as { storageId?: string } | null)?.storageId
      if (!storageId) {
        reject(new Error('Upload response did not contain a storageId'))
        return
      }

      onProgress?.(100)
      resolve({
        storageId,
        name: file.name,
        type: file.type || 'application/octet-stream',
        size: file.size,
      })
    })

    xhr.addEventListener('error', () => {
      cleanup()
      reject(new Error('Upload failed'))
    })

    xhr.addEventListener('abort', () => {
      cleanup()
      reject(new DOMException('Upload aborted', 'AbortError'))
    })

    xhr.send(file)
  })
}

export interface CustomAttachment extends ChatAttachment {
  /**
   * Resolved storage URL from the server, or a local `blob:` object URL for
   * optimistic messages that have not been round-tripped yet.
   */
  url?: string | null
}

export interface CustomMessage extends Omit<Doc<'messages'>, 'attachments'> {
  /**
   * This id should only be used for UI purpose,
   * it could be desynced and holds value of optimistic message
   */
  id: string
  attachments?: CustomAttachment[]
}
// Extending from AI SDK causes lag and infinite deep, using this to check compatibility instead for now
export type _AISDKMessageCompatCheck = CustomMessage & UIMessage

export function customMessageTransform(message: Doc<'messages'>): CustomMessage {
  return {
    ...message,
    id: message._id,
  }
}
