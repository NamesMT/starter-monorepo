import type { AgentObject, AgentsSettings, ChatAttachment, CommonModelSettings, CommonProviderAgentsSettings, CustomProvider, HostedProvider, PersonalContext } from '@local/common/src/chat'
import type { UIMessage } from 'ai'
import type { Doc, Id } from 'backend-convex/convex/_generated/dataModel'
import type { ProviderKeys } from './api-keys'
import { isCustomProviderId, parseProviderBaseUrl } from '@local/common/src/chat'
import { randomStr } from '@namesmt/utils'
import { createContext } from 'reka-ui'
import { reactive } from 'vue'
import { usableKey } from './api-keys'

export interface ChatContext {
  /** All that this browser stores, also of another account. Show `visibleThreads` instead. */
  threads: Ref<Doc<'threads'>[]>
  visibleThreads: ComputedRef<Doc<'threads'>[]>
  threadsKeyed: ComputedRef<Record<Doc<'threads'>['_id'], Doc<'threads'>>>
  pinnedThreadIds: Ref<string[]>
  activeThread: ComputedRef<Doc<'threads'> | undefined>

  hostedProvider: ComputedRef<HostedProvider>
  agentsSettings: Ref<AgentsSettings>
  /** Whose keys are used and saved, see `currentKeyOwner`. */
  apiKeyOwner: ComputedRef<string | undefined>
  apiKeys: ComputedRef<ProviderKeys>
  /**
   * The resolved active agent
   */
  activeAgent: ComputedRef<ResolvedAgent>

  insaneUI: Ref<boolean>
  // Interface soft render key
  interfaceSRK: Ref<number>
}
export const [useChatContext, provideChatContext] = createContext<ChatContext>('chat/root')

/** What to call a provider the user added: its name, or else its host. `unnamed` is the translated `chat.provider.custom`. */
export function customProviderName(custom: CustomProvider, unnamed: string) {
  const baseURL = parseProviderBaseUrl(custom)
  return custom.name?.trim() || (baseURL && new URL(baseURL).host) || unnamed
}

export function displayActiveAgent({ provider, model, custom }: AgentObject, unnamed: string) {
  if (provider === 'hosted')
    return `H/${model}`

  return `${custom
    ? customProviderName(custom, unnamed)
    : provider}/${model}`
}

/** Whether a provider has what it takes to be switched on. */
export function isProviderUsable({ models, custom }: CommonProviderAgentsSettings) {
  return Object.keys(models).length > 0 && (!custom || !!parseProviderBaseUrl(custom))
}

export interface ResolvedAgent extends AgentObject {
  /** Instead of `apiKey`: the key as only the server can read it. */
  sealedKey?: string
  /** The user gave this provider a key, which is gone or was for another address. */
  isKeyMissing?: boolean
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
  apiKeys: ProviderKeys,
): ResolvedAgent {
  const settings = agentsSettings.providers[provider]
  const thinking = agentsSettings.thinking?.[`${provider}/${model}`]
  const ownSettings = (provider === 'hosted'
    ? hostedProvider
    : settings)?.models[model]
  const modelSettings = ownSettings && thinking
    ? { ...ownSettings, thinking }
    : ownSettings

  if (provider === 'hosted')
    return { provider, model, modelSettings }

  const key = usableKey(apiKeys, provider, settings?.custom)
  return {
    provider,
    model,
    modelSettings,
    apiKey: key?.apiKey,
    sealedKey: key?.sealedKey,
    custom: settings?.custom,
    isKeyMissing: !!settings?.needsKey && !key,
  }
}

/** Why the agent cannot be called from this browser; mirrors the server's rules. */
export function agentProblem({ provider, apiKey, sealedKey, custom, isKeyMissing }: ResolvedAgent): 'missingApiKey' | 'missingCustomProvider' | undefined {
  if (provider === 'hosted')
    return undefined

  if (isCustomProviderId(provider) && !custom)
    return 'missingCustomProvider'

  // A custom provider's key is optional, as many local servers have none.
  return isKeyMissing || (!custom && !apiKey && !sealedKey)
    ? 'missingApiKey'
    : undefined
}

/** The reply to a turn sent from here, listed before the server has stored it. */
export function newReply({ provider, model }: AgentObject, threadId: string) {
  // Reactive, as the stream writes to this object and the list renders it.
  return reactive({
    id: `assistant-${Date.now()}_${randomStr(4)}`,
    role: 'assistant',
    provider,
    model,
    parts: [],
    isStreaming: true,
    streamId: `stream-${Date.now()}_${randomStr(4)}`,
    threadId,
  }) as unknown as CustomMessage & { streamId: string }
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

/** Whether a reply ended before it was complete. */
export function isReplyCutShort({ stoppedStreamId, error, cutOff }: Pick<CustomMessage, 'stoppedStreamId' | 'error' | 'cutOff'>) {
  return !!(stoppedStreamId || error || cutOff)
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

/** A message that `ChatInterface` sends as soon as it is set. */
export const useQueuedMessage = () => useState('chat/queuedMessage', () => '')

export async function newThreadAndSubmit(content: string) {
  const queuedMessage = useQueuedMessage()
  await navigateTo('/chat')
  queuedMessage.value = content
}

export interface PostChatStreamArgs {
  threadId: Id<'threads'>
  provider: string
  model: string
  apiKey?: string
  sealedKey?: string
  custom?: CustomProvider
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
  /** Assistant message to regenerate in place. */
  regenerateMessageId?: string
  /** User message to rewrite, replacing it and the replies that followed it. */
  editMessageId?: string
}
/**
 * The JSON body for a chat turn. Split out from the request so it is testable without a
 * Nuxt instance — the caller supplies the nickname and key it looked up.
 */
export function buildChatStreamBody(
  { custom, attachments, attachmentAccept, modelSettings, ...args }: PostChatStreamArgs,
  { nickname, lockerKey }: { nickname: string, lockerKey?: string },
) {
  return {
    threadId: args.threadId,
    lockerKey,
    provider: args.provider,
    model: args.model,
    apiKey: args.apiKey,
    sealedKey: args.sealedKey,
    // Without the name, which is only for this browser. The URL goes as typed: the server parses it too.
    custom: custom && { type: custom.type, baseURL: custom.baseURL },
    content: args.content,
    attachments,
    attachmentAccept,
    modelOptions: modelSettings && {
      temperature: modelSettings.temperature,
      topP: modelSettings.topP,
      maxOutputTokens: modelSettings.maxOutputTokens,
      traits: modelSettings.traits,
      tools: modelSettings.tools,
      thinking: modelSettings.thinking,
    },
    personalContext: args.personalContext,
    context: { from: nickname },
    streamId: args.streamId,
    regenerateMessageId: args.regenerateMessageId,
    editMessageId: args.editMessageId,
  }
}

export async function postChatStream(args: PostChatStreamArgs) {
  const abortController = new AbortController()
  const { convexApiUrl } = useRuntimeConfig().public
  const { $auth, $refreshAuth } = useNuxtApp()

  const post = () => fetch(`${convexApiUrl}/api/chat/stream`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${$auth.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(buildChatStreamBody(args, {
      nickname: getChatNickname(),
      lockerKey: getLockerKey(args.threadId),
    })),
    signal: abortController.signal,
  })

  let response = await post()
  // Only a saved key is refused so, when the token had just expired. Nothing was written yet.
  if (response.status === 401 && args.sealedKey) {
    await $refreshAuth()
    response = await post()
  }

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
    // Convex leaves out what is unset, but this is assigned over messages that can still have them.
    error: message.error,
    cutOff: message.cutOff,
    usage: message.usage,
    stoppedStreamId: message.stoppedStreamId,
  }
}
