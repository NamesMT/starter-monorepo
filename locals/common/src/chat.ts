import { randomStr } from '@namesmt/utils'

export interface AgentObject {
  provider: string
  model: string
  modelSettings?: CommonModelSettings
  apiKey?: string
  /** Only with a provider id from {@link createCustomProviderId}. */
  custom?: CustomProvider
}

/** An endpoint the user added, called with the wire format of its type. */
export interface CustomProvider {
  type: 'openai' | 'anthropic'
  /** As the user typed it; {@link parseProviderBaseUrl} makes sense of it. */
  baseURL: string
  /** For display only: it is neither unique nor sent to the server. */
  name?: string
}

export const MAX_API_KEY_LENGTH = 4096

/** Whether this can be sent as a key: visible ASCII without spaces, or nothing. */
export function isApiKeyText(key: string) {
  return /^[\x21-\x7E]*$/.test(key)
}

/** Unique within one browser's settings. Never has a `/`, which separates provider and model. */
export function createCustomProviderId() {
  return `custom:${randomStr(12)}`
}

export function isCustomProviderId(provider: string) {
  return /^custom:[\w-]{1,64}$/.test(provider)
}

/**
 * The URL a custom provider's requests go below, or `undefined` for one that cannot be used.
 *
 * Takes a base URL or a whole endpoint. A base URL without a version gets `/v1`, as vendors often
 * document it without; an endpoint is taken at its word.
 */
export function parseProviderBaseUrl({ type, baseURL }: Pick<CustomProvider, 'type' | 'baseURL'>): string | undefined {
  let url: URL
  try {
    url = new URL(baseURL.trim())
  }
  catch {
    return undefined
  }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash)
    return undefined

  const path = url.pathname.replace(/\/+$/, '')
  const base = path.replace(/\/(?:chat\/completions|messages)$/, '')
  // OpenAI-compatible paths can be anything, like `/v1beta/openai`.
  const needsVersion = base === path && (!path || (type === 'anthropic' && !/\/v\d\w*$/.test(path)))

  return `${url.origin}${base}${needsVersion
    ? '/v1'
    : ''}`
}

/** The address a custom provider's requests go to, to show it before a key is sent there. */
export function providerRequestUrl(custom: Pick<CustomProvider, 'type' | 'baseURL'>) {
  const base = parseProviderBaseUrl(custom)
  return base && `${base}${custom.type === 'anthropic'
    ? '/messages'
    : '/chat/completions'}`
}

/**
 * Generation parameters applied to a model call (issue #43 — control profiles).
 */
export interface CommonModelGenerationSettings {
  temperature?: number
  topP?: number
  maxOutputTokens?: number
  /** How long to think before the answer; without one, the provider decides. */
  thinking?: ThinkingLevel
}

export const THINKING_LEVELS = ['off', 'low', 'medium', 'high'] as const

export type ThinkingLevel = typeof THINKING_LEVELS[number]

/**
 * Per-model configuration: what the model can do (capabilities) and how it should
 * be called (generation profile, persona traits).
 */
export interface CommonModelSettings extends CommonModelGenerationSettings {
  enabled: boolean
  /** File attachment accept list; empty/undefined means the model takes no files. */
  attachments?: string[]
  /** Persona / behaviour notes appended to the system prompt (issue #44). */
  traits?: string
  /** Whether the built-in tools are offered to this model (issues #41/#42). */
  tools?: boolean
}

/**
 * An ordered piece of a message.
 *
 * Order is why this replaced a flat string plus a sibling tool array: text, reasoning and
 * tool calls interleave, and a separate array cannot express where a call happened.
 */
export interface ChatTextPart {
  type: 'text'
  text: string
}

export interface ChatReasoningPart {
  type: 'reasoning'
  text: string
}

/**
 * A tool call the model made.
 *
 * Modelled as the SDK's `dynamic-tool` because the offered tools are per-model settings, not
 * a fixed compile-time set, so the type cannot be the narrower `tool-${name}`.
 */
export interface ChatToolPart {
  type: 'dynamic-tool'
  toolName: string
  toolCallId: string
  state: 'input-streaming' | 'input-available' | 'output-available' | 'output-error'
  input?: unknown
  output?: unknown
  errorText?: string
}

/** Marks a step boundary in a multi-step tool loop. */
export interface ChatStepStartPart {
  type: 'step-start'
}

export type ChatPart = ChatTextPart | ChatReasoningPart | ChatToolPart | ChatStepStartPart

/** What starts the key of a link that only lets others read a thread. */
export const VIEW_KEY_PREFIX = 'view_'

export function isViewKey(lockerKey: string | undefined) {
  return !!lockerKey?.startsWith(VIEW_KEY_PREFIX)
}

/** Concatenated text of a message, ignoring reasoning and tool parts. */
export function getMessageText(parts: readonly ChatPart[] | undefined): string {
  if (!parts?.length)
    return ''

  return parts
    .filter((part): part is ChatTextPart => part.type === 'text')
    .map(part => part.text)
    .join('')
}

/**
 * Appends streamed text, continuing the trailing text part when there is one so a stream does
 * not produce one part per token.
 *
 * Mutates in place on purpose: this runs per token, so rebuilding the array would make a long
 * stream quadratic.
 */
export function appendTextPart(parts: ChatPart[], text: string): void {
  const last = parts.at(-1)

  if (last?.type === 'text') {
    last.text += text
    return
  }

  parts.push({ type: 'text', text })
}

/** Appends streamed reasoning, coalescing like {@link appendTextPart}. */
export function appendReasoningPart(parts: ChatPart[], text: string): void {
  const last = parts.at(-1)

  if (last?.type === 'reasoning') {
    last.text += text
    return
  }

  parts.push({ type: 'reasoning', text })
}

/**
 * Appends or updates the tool part for `toolCallId`.
 *
 * A tool call arrives in pieces (input, then output or an error), so parts are matched by id
 * and merged instead of appended twice.
 */
export function upsertToolPart(parts: ChatPart[], patch: Partial<ChatToolPart> & { toolCallId: string }): void {
  const existing = parts.find((part): part is ChatToolPart =>
    part.type === 'dynamic-tool' && part.toolCallId === patch.toolCallId)

  if (existing) {
    Object.assign(existing, patch)
    return
  }

  // A result chunk can arrive for a call we never saw, so fall back to a placeholder name.
  parts.push({
    type: 'dynamic-tool',
    state: 'input-available',
    toolName: 'tool',
    ...patch,
  } as ChatToolPart)
}

/**
 * Personal context about the user, injected into the system prompt (issue #44).
 */
export interface PersonalContext {
  /** "About you" — who the user is, their background and preferences. */
  aboutYou?: string
  /** Free-form personal custom instructions the assistant should always follow. */
  customInstructions?: string
}

export interface AgentsSettings {
  providers: {
    /**
     * Note that `hosted` will not be accessible here and not persisted to IDB
     */
    [name: string]: CommonProviderAgentsSettings
  }
  /**
   * A special string in format of `provider/model`, `model` could be empty
   * so that the default model is always used (in the future where we add multi-acounts settings link)
   *
   * Note that `selectedAgent` is not the source of truth whether
   * which model is used, bad config will fallback to default hosted model.
   */
  selectedAgent: string
  /** By `provider/model`. Not in `providers`, which does not have the hosted ones. */
  thinking?: Record<string, ThinkingLevel>
  /** Personal context shared across all providers/models. */
  personalContext?: PersonalContext
}

export interface HostedProvider extends CommonProviderAgentsSettings {
  enabled: true
  default: string
}

export interface CommonProviderAgentsSettings {
  enabled: boolean
  /** The user gave this custom provider a key. Without one, nothing is sent to it. */
  needsKey?: boolean
  /** Only on providers the user added, whose key in the record is a {@link createCustomProviderId}. */
  custom?: CustomProvider
  models: {
    [key: string]: CommonModelSettings
  }
  default?: string
}

/**
 * A file attached to a chat message. The bytes live in Convex file storage, this
 * is only the reference/metadata persisted alongside the message.
 */
export interface ChatAttachment {
  storageId: string
  name: string
  type: string
  size: number
}

/** Why a reply failed, as far as the server can tell. `chat.error.<code>` is the text for it. */
export const CHAT_ERROR_CODES = [
  'apiKey',
  'rateLimited',
  'refused',
  'unavailable',
  'timedOut',
  'notStarted',
  'unknown',
] as const

/** A failure is kept beside the parts of a message, so that it is never taken for the model's words. */
export interface ChatReplyError {
  /** One of {@link CHAT_ERROR_CODES}, unless a newer version stored it. */
  code: string
  /** What the provider said, in its own language. */
  detail?: string
}

/** The translation key for what went wrong. */
export function chatErrorKey({ code }: ChatReplyError) {
  return `chat.error.${CHAT_ERROR_CODES.find(known => known === code) ?? 'unknown'}`
}

/** The tokens of a reply, all its steps together, as its provider counted them. */
export interface ChatTokenUsage {
  /** The whole prompt, with what came from the provider's cache. */
  input: number
  /** Those of `input` that came from the cache, which cost less. */
  cached?: number
  /** With the thinking. */
  output: number
  thinking?: number
}

/**
 * Metadata attached to the chat stream `start`/`finish` events so the client can
 * reconcile its optimistic messages with the ones the server persisted.
 */
export interface ChatStreamMetadata {
  /** Convex id of the assistant message being streamed. */
  messageId: string
  /** Convex id of the user message that triggered this stream, when known. */
  userMessageId?: string
  streamId: string
  /** Last chunk of a regenerate or edit: whether nothing was saved, so the thread is as it was. */
  discarded?: boolean
  /** Last chunk: why the reply failed. */
  error?: ChatReplyError
  /** Last chunk: whether the reply ended at a limit, so its end is missing. */
  cutOff?: boolean
  /** Last chunk: missing if the provider did not tell, or the reply was stopped. */
  usage?: ChatTokenUsage
}

/**
 * Attachment limits, shared by the client UX validation and the server-side enforcement.
 */
export const CHAT_ATTACHMENT_LIMITS = {
  maxCount: 5,
  /** 10 MiB */
  maxFileSize: 10 * 1024 * 1024,
  /** All files of a message. The server holds them in memory, of which a Convex HTTP action has 64 MiB. */
  maxTotalSize: 10 * 1024 * 1024,
} as const

/** Why this many files cannot be sent, or `undefined` when they can. */
export function attachmentCountError(count: number) {
  return count > CHAT_ATTACHMENT_LIMITS.maxCount
    ? `You can attach at most ${CHAT_ATTACHMENT_LIMITS.maxCount} files`
    : undefined
}

/** Why files of this size together cannot be sent, or `undefined` when they can. */
export function attachmentTotalSizeError(bytes: number) {
  return bytes > CHAT_ATTACHMENT_LIMITS.maxTotalSize
    ? `The attachments of a message can have at most ${formatFileSize(CHAT_ATTACHMENT_LIMITS.maxTotalSize)} together`
    : undefined
}

/**
 * Upper bounds on what a single turn may put into the prompt.
 *
 * Every field here is client-supplied and concatenated into the request, and the deployment
 * pays for the tokens. Without a ceiling a caller sends a multi-megabyte message and a huge
 * `maxOutputTokens` and turns one request into an arbitrarily expensive one.
 */
export const CHAT_INPUT_LIMITS = {
  /** Characters of a single message. */
  maxContentLength: 32_000,
  /** Characters of user-supplied persona/context text. */
  maxContextLength: 4_000,
  /** Output tokens a caller may request; the rest is the model's own default. */
  maxOutputTokens: 8_000,
} as const

/**
 * One entry in the hosted free chain: where to reach it and what it can do.
 *
 * `id` is the selection/catalogue key; `modelId` is what goes on the wire. They differ
 * because two providers can use the same wire name for different things.
 */
export interface HostedFreeModel extends CommonModelSettings {
  id: string
  /** OpenAI-compatible base URL. `{NAME}` in it is the value of that environment variable. */
  baseURL: string
  /** Model id sent to that endpoint. */
  modelId: string
  /** Environment variable holding this provider's key; omitted means keyless. */
  apiKeyEnv?: string
  /** Takes a {@link ThinkingLevel}. */
  canThink?: boolean
}

/**
 * The ordered free chain behind `auto/free`.
 *
 * Order is the failover order: those with a daily budget first, best first, then the slow one that
 * needs no key and so answers when the others have none or have spent theirs. `ai-fallback` walks this
 * list until one answers.
 */
export const HOSTED_FREE_CHAIN: HostedFreeModel[] = [
  {
    id: 'openrouter/free',
    baseURL: 'https://openrouter.ai/api/v1',
    modelId: 'openrouter/free',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    canThink: true,
    enabled: true,
    attachments: ['image/*', 'application/pdf'],
    tools: true,
  },
  {
    id: 'groq/gpt-oss-120b',
    baseURL: 'https://api.groq.com/openai/v1',
    modelId: 'openai/gpt-oss-120b',
    apiKeyEnv: 'GROQ_API_KEY',
    canThink: true,
    enabled: true,
    attachments: [],
    tools: true,
  },
  {
    id: 'cloudflare/gemma-4-26b',
    baseURL: 'https://api.cloudflare.com/client/v4/accounts/{CLOUDFLARE_ACCOUNT_ID}/ai/v1',
    modelId: '@cf/google/gemma-4-26b-a4b-it',
    apiKeyEnv: 'CLOUDFLARE_AI_TOKEN',
    enabled: true,
    attachments: [],
    tools: true,
  },
  {
    id: 'groq/gpt-oss-20b',
    baseURL: 'https://api.groq.com/openai/v1',
    modelId: 'openai/gpt-oss-20b',
    apiKeyEnv: 'GROQ_API_KEY',
    canThink: true,
    enabled: true,
    attachments: [],
    tools: true,
  },
  {
    id: 'pollinations/openai',
    baseURL: 'https://text.pollinations.ai/v1',
    modelId: 'openai',
    enabled: true,
    attachments: [],
    tools: true,
  },
]

/** The default hosted entry: the whole free chain with automatic failover. */
export const HOSTED_AUTO_MODEL = 'auto/free'

/**
 * The built-in hosted models, defined once so the client picker and the server's
 * capability checks cannot drift apart.
 *
 * Any member of the chain may end up answering for `auto/free`, so it takes only the attachments
 * all of them do: none. Pick a specific model to send an image.
 */
export const HOSTED_MODELS: Record<string, CommonModelSettings> = {
  [HOSTED_AUTO_MODEL]: {
    enabled: true,
    attachments: [],
    tools: true,
  },
}

for (const entry of HOSTED_FREE_CHAIN) {
  HOSTED_MODELS[entry.id] ??= {
    enabled: entry.enabled,
    attachments: entry.attachments,
    tools: entry.tools,
  }
}

/** Looks up a hosted chain entry by its catalogue id. */
export function getHostedFreeModel(id: string): HostedFreeModel | undefined {
  return HOSTED_FREE_CHAIN.find(entry => entry.id === id)
}

/** Whether to offer {@link THINKING_LEVELS}. What a model of the user's own provider can do is not known here. */
export function canSetThinking({ provider, model }: Pick<AgentObject, 'provider' | 'model'>) {
  return provider !== 'hosted' || model === HOSTED_AUTO_MODEL || !!getHostedFreeModel(model)?.canThink
}

/** The model the hosted provider falls back to, and the default selected agent. */
export const HOSTED_DEFAULT_MODEL = HOSTED_AUTO_MODEL

/**
 * Builds the hosted provider descriptor. A function rather than a constant so each
 * caller gets its own object to hand to reactive state.
 *
 * `usable`: only these models, as the others lack their key.
 */
export function getHostedProvider(usable?: string[]): HostedProvider {
  return {
    enabled: true,
    models: usable
      ? Object.fromEntries(Object.entries(HOSTED_MODELS).filter(([id]) => usable.includes(id)))
      : HOSTED_MODELS,
    default: HOSTED_DEFAULT_MODEL,
  }
}

/** Human readable file size, e.g. `1.4 MB`. */
export function formatFileSize(bytes: number) {
  if (!Number.isFinite(bytes) || bytes < 0)
    return ''
  if (bytes < 1024)
    return `${bytes} B`
  const units = ['KB', 'MB', 'GB'] as const
  let value = bytes / 1024
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex++
  }
  return `${value.toFixed(value >= 10
    ? 0
    : 1)} ${units[unitIndex]}`
}

/**
 * Checks a file against an attachment `accept` list.
 *
 * An entry is an exact MIME type (`image/png`), a MIME wildcard (`image/*`),
 * the catch-all wildcard alone or with a slash (`*`), or a file extension (`.pdf`).
 *
 * An empty list means the model takes no files — the same reading as the
 * `CommonModelSettings.attachments` doc and the hosted chain's keyless members, which
 * declare `[]`. Returning `true` here shipped files to models that cannot accept them.
 */
export function matchesAttachmentAccept(type: string, name: string, accept: readonly string[]) {
  if (!accept.length)
    return false

  const lowerType = type.toLowerCase()
  const lowerName = name.toLowerCase()

  return accept.some((rawEntry) => {
    const entry = rawEntry.trim().toLowerCase()
    if (!entry)
      return false
    // The catch-all wildcard, with or without the type slash.
    if (entry === '*' || entry === '*/*')
      return true
    if (entry.startsWith('.'))
      return lowerName.endsWith(entry)
    if (entry.endsWith('/*'))
      return lowerType.startsWith(entry.slice(0, -1))
    return lowerType === entry
  })
}

/**
 * Conversation history sent to the model.
 *
 * A thread is unbounded, so replaying the whole transcript every turn grows cost, latency
 * and the context window without limit. We send a window of recent messages instead.
 */
export const CHAT_HISTORY_LIMITS = {
  /** Recent messages kept in the prompt; generous enough for a coherent conversation. */
  maxMessages: 40,
} as const

/**
 * Keeps the most recent `maxMessages` as a window for the model prompt.
 *
 * The window must not start on an assistant message: Anthropic rejects that with a 400, and
 * our transcript count is odd because the in-flight assistant reply is excluded before this
 * runs, so an even window would otherwise open on a reply. Any such leading reply is dropped
 * (it is the answer to a user turn that fell outside the window, so it is the orphan).
 * Always keeps at least one message.
 */
export function windowChatHistory<T extends { role: string }>(
  messages: readonly T[],
  maxMessages: number = CHAT_HISTORY_LIMITS.maxMessages,
): T[] {
  if (!messages.length)
    return []

  const capped = Math.max(1, maxMessages)
  const window = messages.length <= capped
    ? [...messages]
    : messages.slice(-capped)

  const firstUserAt = window.findIndex(message => message.role === 'user')

  return firstUserAt > 0
    ? window.slice(firstUserAt)
    : window
}
