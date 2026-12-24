<!-- eslint-disable no-console -->
<script setup lang="ts">
import type { AgentObject, ChatAttachment, ChatPart } from '@local/common/src/chat'
import type { Doc, Id } from 'backend-convex/convex/_generated/dataModel'
import type Lenis from 'lenis'
import type { ChatAttachmentItem } from '#layers/nuxt-layer-chat/app/utils/chat/attachments'
import { appendTextPart, attachmentCountError, getMessageText } from '@local/common/src/chat'
import { applyStreamChunk, readStreamMetadata, readStreamVerdict } from '@local/common/src/chatStream'
import { objectPick, randomStr, sleep, uniquePromise } from '@namesmt/utils'
import { parseJsonEventStream, uiMessageChunkSchema } from 'ai'
import { api } from 'backend-convex/convex/_generated/api'
import { useConvexClient } from 'convex-vue'
import { countdown, debounce, getInstance, throttle } from 'kontroll'
import { VueLenis } from 'lenis/vue'
import { toast } from 'vue-sonner'

const { $auth } = useNuxtApp()
const convex = useConvexClient()
const chatContext = useChatContext()
const { ts } = useI18n()

// Lenis have bug with useTemplateRef
const lenisRef = ref<{ $el: HTMLElement, lenis: Lenis }>()
const { y: scrollY } = useScroll(computed(() => lenisRef.value?.$el))
const nearTopBottom = computed(() => {
  const el = lenisRef.value?.$el
  const lenis = lenisRef.value?.lenis
  if (!el || !lenis)
    return [null, null]

  const currentScroll = Math.ceil(lenis.targetScroll || scrollY.value)

  const gapFromTop = currentScroll
  const gapFromBottom = el.scrollHeight - el.clientHeight - currentScroll

  const nearTop = gapFromTop < 369
  const nearBottom = gapFromBottom < 369
  return [
    nearTop && gapFromTop + 1,
    nearBottom && gapFromBottom + 1,
    lenis.targetScroll,
    scrollY.value,
  ]
})

const threadIdRef = useThreadIdRef()
const isThreadFrozen = computed(() => chatContext.activeThread.value?.frozen)
/**
 * Whether this browser may rewrite the thread's history.
 *
 * Mirrors the server rule: edit and regenerate destroy content, so they are owner-only — a
 * share recipient may read and continue a thread but not rewrite it. The server enforces this;
 * hiding the controls keeps the UI from offering an action that will be refused.
 */
const canRewriteThread = computed(() => {
  const thread = chatContext.activeThread.value
  if (!thread)
    return false

  return thread.userId
    ? thread.userId === $auth.user?.id
    : true
})
const fetchKey = ref(0)
/** Makes the next fetch also remove messages the server no longer has. */
let dropMissingNext = false

const cachedThreadsMessages: {
  [threadId: string]: Array<CustomMessage>
} = {}
const messages = ref<Array<CustomMessage>>([])
const streamingMessagesMap = reactive<Record<string, true>>({ })
/** True while the thread's assistant reply is still streaming. */
const isStreaming = computed(() => Object.keys(streamingMessagesMap).length > 0)

/**
 * Stop handle per live stream, so the composer's stop button can reach the one it belongs to.
 */
const activeStreams = reactive<Record<string, { message: CustomMessage, abort: () => Promise<void> }>>({})

/**
 * Finds a message by either identifier.
 *
 * `id` starts as a local placeholder and `_id` only arrives with the stream metadata, so a
 * caller holding one of them (a handler gets `_id`, a list key uses `id`) must not miss the
 * message it means. Keying a map on a single field silently returned `undefined` for every
 * message created in the current session.
 */
function findMessageById(id: string): CustomMessage | undefined {
  return messages.value.find(message => message.id === id || message._id === id)
}
const isFetching = ref(false)
const chatInput = ref('')

const attachments = useChatAttachments()
/** Guards against a second submit while a previous one is still uploading/sending. */
const isSubmitting = ref(false)

/**
 * Merges server messages into the local list by `_id`.
 *
 * This keeps object identity (so a streaming write resolves to the same message the
 * render layer holds), adds messages created by other users/tabs, and never clobbers
 * the content of a message that is currently streaming locally.
 */
function mergeServerMessages(serverMessages: Doc<'messages'>[]) {
  const byId = new Map<string, CustomMessage>()
  for (const message of messages.value) {
    if (message._id)
      byId.set(message._id, message)
  }

  for (const serverMessage of serverMessages) {
    const existing = byId.get(serverMessage._id)

    if (existing) {
      if (existing.streamId && streamingMessagesMap[existing.streamId])
        continue

      // Local object URLs on optimistic attachments are superseded by the server's
      // resolved URLs, so release them once we overwrite the message.
      for (const attachment of existing.attachments ?? []) {
        if (attachment.url?.startsWith('blob:'))
          URL.revokeObjectURL(attachment.url)
      }

      // The list is keyed by `id`, so keeping it keeps the card mounted.
      Object.assign(existing, customMessageTransform(serverMessage), { id: existing.id })
      continue
    }

    const transformed = customMessageTransform(serverMessage)
    messages.value.push(transformed)
    byId.set(serverMessage._id, transformed)
  }
}

// Fetch messages as needed and resume streams
const { ignoreUpdates: ignorePathUpdate } = watchIgnorable(
  [threadIdRef, fetchKey],
  async ([threadId], [oldThreadId]) => {
    if (oldThreadId)
      cachedThreadsMessages[oldThreadId] = messages.value

    messages.value = cachedThreadsMessages[threadId as string] ?? []

    const droppable = dropMissingNext
      ? settledIds(messages.value)
      : new Set<string>()
    dropMissingNext = false

    nextTick(() => { doScrollBottom({ smooth: false, maybe: true }) })

    if (threadId) {
      isFetching.value = true
      await convex.query(api.messages.listByThread, {
        threadId: threadId as Doc<'threads'>['_id'],
        lockerKey: getLockerKey(threadId),
      })
        .then((messagesFromConvex) => {
          if (threadIdRef.value === threadId) {
            if (threadId === oldThreadId) {
              messages.value = withoutMissing(messages.value, messagesFromConvex, droppable)
              adoptStoredTurn(messages.value, messagesFromConvex)
              mergeServerMessages(messagesFromConvex)
            }
            else {
              messages.value = messagesFromConvex.map(customMessageTransform)
            }
          }
        })
        .catch((e) => {
          console.error('Failed to fetch messages:', e)
          messages.value = []

          // If the owner have deleted the thread, remove it locally
          // (or the demo crons cleaned it)
          if (getConvexErrorMessage(e) === 'Thread not found') {
            toast.error(ts('chat.toast.threadRemovedExternal'))

            const foundAt = chatContext.threads.value.findIndex(t => t._id === threadId)
            if (foundAt !== -1)
              chatContext.threads.value.splice(foundAt, 1)
          }
        })
        .finally(() => {
          if (threadIdRef.value === threadId)
            isFetching.value = false
        })

      // Check for unfinished streams to resume
      for (const message of messages.value) {
        if (
          message.role === 'assistant'
          && message.isStreaming
          && message.streamId
        ) {
          console.log('Attempting to resume stream for session:', message.streamId)
          nextTick(() => { uniquePromise(message.streamId!, () => resumeStreamToMessage(message.streamId!, message.id)) })
        }
        else if (message.stoppedStreamId) {
          followLastSave(message._id, threadId)
        }
      }

      if (threadId !== oldThreadId)
        nextTick(() => doScrollBottom({ tries: 6 }))
    }
  },
  { immediate: true },
)

// Also checked when a stream ends: one that outlived a thread switch no longer writes to the list.
const latestMessageId = ref<string | null>(null)
watch([latestMessageId, isStreaming], () => {
  // Waits a moment, so a message sent from here has its id by then.
  debounce(100, () => {
    if (isStreaming.value || !latestMessageId.value || findMessageById(latestMessageId.value))
      return
    dropMissingNext = true
    ++fetchKey.value
  }, { key: 'latestMessage' })
})

// Efficient concurrent syncing support using counter Query.
let unsubscribeMessagesCount: (() => void) | undefined
watchImmediate(threadIdRef, (threadId) => {
  // Drop the previous subscription before switching thread, and on scope teardown below,
  // otherwise the last one outlives the component.
  unsubscribeMessagesCount?.()
  unsubscribeMessagesCount = undefined
  latestMessageId.value = null

  if (!threadId)
    return

  console.log(`Subscribing to: ${threadId}`)
  const args = {
    threadId: threadId as Id<'threads'>,
    lockerKey: getLockerKey(threadId),
  }
  const { unsubscribe: unsubscribeLatest } = convex.onUpdate(
    api.messages.latestIdByThread,
    args,
    (id) => { latestMessageId.value = id },
    // Functions deployed before this query: the count alone still works.
    error => console.warn('Cannot follow the latest message:', error),
  )
  const { unsubscribe } = convex.onUpdate(
    api.messages.countByThread,
    args,
    (count) => {
      // Fewer than stored here: an edit dropped the messages that followed it.
      const isShrunk = !isStreaming.value && count < messages.value.filter(message => message._id).length
      dropMissingNext ||= isShrunk
      if (isShrunk || count > messages.value.length)
        debounce(100, () => { ++fetchKey.value }, { key: 'messagesCount' })
    },
  )
  unsubscribeMessagesCount = () => {
    unsubscribe()
    unsubscribeLatest()
    console.log(`Unsubscribed from: ${threadId}`)
  }
})
onScopeDispose(() => {
  unsubscribeMessagesCount?.()
  unsubscribeMessagesCount = undefined
})

/** Refused turns waiting to go back into the composer, by thread. */
const refusedDrafts: { [threadId: string]: { text: string, files: ChatAttachmentItem[] }[] } = {}

/** Not while its thread is closed, nor during a submit, which would send or clear them. */
function returnRefusedDrafts() {
  if (isSubmitting.value)
    return

  for (const draft of refusedDrafts[threadIdRef.value] ?? []) {
    chatInput.value = restoreDraft(draft.text, chatInput.value)
    attachments.restore(draft.files)
  }
  delete refusedDrafts[threadIdRef.value]
}
watch([threadIdRef, isSubmitting], returnRefusedDrafts)

interface HandleSubmitArgs {
  input: string
}
async function handleSubmit({ input }: HandleSubmitArgs) {
  const userInput = input.trim()
  const hasAttachments = attachments.hasAttachments.value
  if (!userInput && !hasAttachments)
    return

  if (isSubmitting.value)
    return

  const countError = attachmentCountError(attachments.items.value.length)
  if (countError)
    return toast.error(countError)

  if (isThreadFrozen.value) {
    const lastMessage = messages.value.at(-1)
    if (!lastMessage)
      throw new Error(`Can't branch off empty thread`)

    return await _branchThreadFromMessage({
      messageId: lastMessage._id,
      lockerKey: getLockerKey(lastMessage.threadId),
    })
      .then(() => { sleep(500).then(() => handleSubmit({ input })) })
  }

  isSubmitting.value = true

  try {
    // Create new thread
    if (!threadIdRef.value) {
      const { threadId: newThreadId, lockerKey } = await createNewThread(convex, {
        title: userInput || attachments.items.value[0]?.name || 'New chat',
      })
      ignorePathUpdate(() => { threadIdRef.value = newThreadId })

      // A guest's key is minted server-side; keep it so this browser can return to the thread.
      if (lockerKey)
        setLockerKey(newThreadId, lockerKey)

      // Asynchronously generates a new initial thread title
      generateThreadTitle(convex, { threadId: newThreadId, lockerKey })
    }

    await until(threadIdRef).toBeTruthy({ timeout: 5000, throwOnTimeout: true })

    const currentThreadId = threadIdRef.value as Id<'threads'>

    // Upload staged attachments first, so the composer can show real progress and the
    // chat request only carries lightweight storage references.
    let uploadedAttachments: ChatAttachment[] = []
    if (hasAttachments) {
      try {
        uploadedAttachments = await attachments.uploadAll({
          convex,
          threadId: currentThreadId,
          lockerKey: getLockerKey(currentThreadId),
        })
      }
      catch (error) {
        toast.error(ts('chat.toast.attachmentsUploadFailed'))
        console.error('Failed to upload attachments:', error)
        return
      }

      // Another thread was opened during the upload. The message stays in the composer, unsent.
      if (threadIdRef.value !== currentThreadId)
        return
    }

    // Hand the staged items to the optimistic message. `takeAll` deliberately keeps the
    // local preview object URLs alive (they are revoked later, once the server-provided
    // URLs replace them) instead of revoking them here.
    const takenAttachments = attachments.takeAll()
    const optimisticAttachments = takenAttachments.map(item => ({
      storageId: item.storageId!,
      name: item.name,
      type: item.type,
      size: item.size,
      url: item.previewUrl ?? null,
    }))

    const streamId = `stream-${Date.now()}_${randomStr(4)}`

    // Optimistically add the messages
    const userMessage = {
      id: `user-${Date.now()}_${randomStr(4)}`,
      role: 'user',
      parts: [
        { type: 'text', text: userInput },
      ],
      context: {
        from: getChatNickname(),
      },
      attachments: optimisticAttachments,
    } as any as CustomMessage
    const agent = chatContext.activeAgent.value
    const targetMessage = {
      id: `assistant-${Date.now()}_${randomStr(4)}`,
      role: 'assistant',
      provider: agent.provider,
      model: agent.model,
      parts: [],
      isStreaming: true,
      streamId,
    } as any as CustomMessage

    messages.value.push(userMessage)
    messages.value.push(targetMessage)

    chatInput.value = ''

    nextTick(() => { doScrollBottom({ tries: 2 }) })

    targetMessage.threadId = currentThreadId

    // Wraps in a kontroller to make sure there is only one stream on the same message
    throttle(
      1,
      () => streamToMessage({
        message: targetMessage,
        agent,
        userMessage,
        content: userInput,
        attachments: uploadedAttachments,
        streamId,
        onRefused: () => {
          const withoutTurn = (list: CustomMessage[]) => list.filter(m => m.id !== userMessage.id && m.id !== targetMessage.id)
          messages.value = withoutTurn(messages.value)
          cachedThreadsMessages[currentThreadId] = withoutTurn(cachedThreadsMessages[currentThreadId] ?? []);

          (refusedDrafts[currentThreadId] ??= []).push({ text: userInput, files: takenAttachments })
          returnRefusedDrafts()
        },
      }),
      { key: `messageStream-${streamId}` },
    )
  }
  finally {
    isSubmitting.value = false
  }
}

async function resumeStreamToMessage(streamSessionId: string, messageId: string) {
  const message = findMessageById(messageId)
  if (!message)
    return console.warn('Trying to resume stream for message that does not exist:', messageId)

  // Keyed to match the polling loop registered by `pollToMessage`, so this actually detects it.
  if (getInstance(`messageStream-${streamSessionId}`))
    return console.warn('Trying to resume stream for message that is currently streaming:', messageId)

  // Currently SSE resume not implemented yet
  // await streamToMessage({ message, resumeStreamId: streamSessionId })

  // Using custom convex polling resume instead
  await pollToMessage({ message, resumeStreamId: streamSessionId })
}

interface PollToMessageArgs {
  message: CustomMessage
  resumeStreamId: string
  threadId?: string
}
async function pollToMessage({ message, resumeStreamId, threadId = threadIdRef.value }: PollToMessageArgs) {
  if (threadId && threadId !== threadIdRef.value) {
    console.warn('User changed thread, poll stopped.')
    delete streamingMessagesMap[resumeStreamId]
    delete activeStreams[resumeStreamId]
    return
  }

  streamingMessagesMap[resumeStreamId] = true
  activeStreams[resumeStreamId] = {
    message,
    abort: () => requestStop(message._id, threadId).catch(error => console.warn('Stop request failed:', error)),
  }
  console.log(`Polling: ${message.id}`)

  const messageFromConvex = await convex.query(api.messages.get, {
    messageId: message._id,
    lockerKey: getLockerKey(threadId),
  })
  Object.assign(message, objectPick(messageFromConvex, ['parts', 'context', 'isStreaming']))

  if (message.isStreaming) {
    // Wraps in a kontroller to make sure there is only one stream on the same message
    countdown(
      500,
      () => { nextTick(() => { pollToMessage({ message, resumeStreamId, threadId }) }) },
      { key: `messageStream-${resumeStreamId}` },
    )
  }
  else {
    console.log(`Poll completed: ${message.id}`)
    delete streamingMessagesMap[resumeStreamId]
    delete activeStreams[resumeStreamId]
    if (messageFromConvex.stoppedStreamId)
      followLastSave(message._id, threadId)
  }

  nextTick(() => { doScrollBottom({ maybe: true }) })
}

/** A stop closes a reply before its last save, which clears `stoppedStreamId`. */
function followLastSave(messageId: Id<'messages'>, threadId: string) {
  const { unsubscribe } = convex.onUpdate(
    api.messages.get,
    {
      messageId,
      lockerKey: getLockerKey(threadId),
    },
    (stored) => {
      const message = findMessageById(messageId)
      if (message && !message.isStreaming && !stored.isStreaming && !stored.stoppedStreamId)
        Object.assign(message, { parts: stored.parts, stoppedStreamId: undefined })
    },
    () => {},
  )
  // The save may never come, when its action died.
  setTimeout(unsubscribe, 10_000)
}

interface StreamToMessageArgs {
  message: CustomMessage
  agent: AgentObject
  /** The optimistic user message, reconciled with its server id from stream metadata. */
  userMessage?: CustomMessage
  content?: string
  attachments?: ChatAttachment[]
  streamId?: string
  resumeStreamId?: string
  /** Assistant message to regenerate in place instead of adding a new turn. */
  regenerateMessageId?: string
  /** User message to rewrite; the server drops the replies that followed it. */
  editMessageId?: string
  /** Undoes the optimistic changes when the server kept the old content, instead of showing the error as the reply. */
  onDiscarded?: () => void
  /** Takes back a new turn the server refused (4xx), which stored nothing. */
  onRefused?: () => void
}

/**
 * Resolves the live object for a message we may have created optimistically.
 *
 * The message list is periodically reconciled with the server, which can replace the
 * array (and therefore the object) while a stream is in flight. Writing through this
 * resolver keeps streamed text attached to whatever instance is currently rendered.
 */
function resolveStreamingMessage(message: CustomMessage) {
  if (message._id) {
    const byId = messages.value.find(m => m._id === message._id)
    if (byId)
      return byId
  }
  if (message.streamId) {
    const byStream = messages.value.find(m => m.streamId === message.streamId)
    if (byStream)
      return byStream
  }
  return message
}

async function requestStop(messageId: Id<'messages'>, threadId: string) {
  await convex.mutation(api.messages.requestStop, {
    messageId,
    lockerKey: getLockerKey(threadId),
  })
}

async function stopStreaming() {
  const handles = Object.values(activeStreams)
  if (!handles.length)
    return

  await Promise.all(handles.map(handle => handle.abort()))
}

async function streamToMessage({ message, agent, userMessage, content, attachments, streamId, resumeStreamId, regenerateMessageId, editMessageId, onDiscarded, onRefused }: StreamToMessageArgs) {
  const streamKey = (streamId ?? resumeStreamId ?? regenerateMessageId ?? editMessageId)!
  /** Pending throttled render timer, cleared once the stream settles. */
  let flushTimer: ReturnType<typeof setTimeout> | undefined

  // Declared outside the try so the catch/finally paths can still settle the parts.
  let parts: ChatPart[] = []
  let verdict: ReturnType<typeof readStreamVerdict>
  let stopped = false
  let isFinished = false
  const currentThreadId = threadIdRef.value

  /** Undoes the optimistic changes of a regenerate or edit, then lets the server's version win. */
  function putBack(reason?: string) {
    if (reason?.trim() && !stopped)
      toast.error(reason.trim())

    // After switching thread, `messages` belongs to another one; coming back refetches this one.
    if (currentThreadId === threadIdRef.value) {
      onDiscarded?.()
      refetch()
    }
  }

  /** After this stream has settled: the merge skips a live one. */
  function refetch() {
    nextTick(() => {
      if (currentThreadId !== threadIdRef.value)
        return
      dropMissingNext = true
      ++fetchKey.value
    })
  }

  try {
    streamingMessagesMap[streamKey] = true

    const { response, abortController } = await postChatStream({
      threadId: currentThreadId as Id<'threads'>,
      ...agent,
      attachmentAccept: agent.modelSettings?.attachments,
      personalContext: chatContext.agentsSettings.value.personalContext,
      content,
      attachments,
      streamId,
      resumeStreamId,
      regenerateMessageId,
      editMessageId,
    })

    // Expose a stop handle for this stream while it runs.
    activeStreams[streamKey] = {
      message,
      abort: async () => {
        stopped = true
        // Cooperative: ask the server to stop, which the generating action polls. The
        // response stream is left open so the partial text still arrives and is saved.
        const target = resolveStreamingMessage(message)
        if (target._id) {
          await requestStop(target._id, currentThreadId).catch((error) => {
            console.warn('Stop request failed:', error)
            // Fall back to dropping the connection so the UI is not stuck streaming.
            abortController.abort()
          })
        }
        else {
          abortController.abort()
        }
      },
    }

    if (!response.ok) {
      const errorText = await response.text()

      if (response.status < 500) {
        const reason = chatErrorMessage(errorText)
        if (!onRefused)
          throw new Error(reason)

        toast.error(reason)
        onRefused()
        return
      }

      throw new Error(`API Error: ${response.status} ${response.statusText} - ${errorText}`)
    }

    if (!response.body) {
      throw new Error('Response body is null')
    }

    message.isStreaming = true

    // Accumulate locally so switching the resolved target (e.g. after a server
    // reconciliation) never loses already-streamed text. Parts are built with the same
    // helpers the server uses, so the optimistic view matches what gets persisted.
    parts = []

    // Re-parsing the whole markdown (including shiki-highlighted code) on every token is
    // what made long streams janky. Flush the accumulated text on a throttle instead and
    // let the interval grow with the message so the per-flush render cost stays bounded.
    let lastFlushAt = 0

    function flushStreamedText() {
      if (flushTimer) {
        clearTimeout(flushTimer)
        flushTimer = undefined
      }

      lastFlushAt = Date.now()
      // A fresh array each flush: `parts` is mutated in place as tokens arrive, and Vue only
      // tracks the assignment, so handing it the same array again would render nothing.
      resolveStreamingMessage(message).parts = [...parts]
      nextTick(() => { doScrollBottom({ maybe: true }) })
    }

    function scheduleStreamFlush() {
      const interval = Math.min(250, 60 + Math.floor(getMessageText(parts).length / 120))
      const elapsed = Date.now() - lastFlushAt

      if (elapsed >= interval) {
        flushStreamedText()
        return
      }

      if (!flushTimer)
        flushTimer = setTimeout(flushStreamedText, interval - elapsed)
    }

    // `parseJsonEventStream` handles SSE framing/decoding for us, so we no longer need
    // to assume anything about chunk boundaries.
    const parsedStream = parseJsonEventStream({ stream: response.body, schema: uiMessageChunkSchema })

    for await (const event of parsedStream) {
      if (currentThreadId !== threadIdRef.value) {
        console.warn('User changed thread, stopping stream...')
        abortController.abort()
        break
      }

      if (!event.success) {
        console.warn('Failed to parse chat stream event:', event.error)
        continue
      }

      const chunk = event.value

      // Reconcile our optimistic objects with the server ids before anything else, then let
      // the shared accumulator handle the content chunks (see `chatStream` in `@local/common`).
      const { messageId, userMessageId, streamId: chunkStreamId } = readStreamMetadata(chunk)
      if (messageId)
        message._id = messageId as Id<'messages'>
      if (chunkStreamId)
        message.streamId = chunkStreamId
      if (userMessageId && userMessage)
        userMessage._id = userMessageId as Id<'messages'>

      applyStreamChunk(parts, chunk)
      verdict = readStreamVerdict(chunk) ?? verdict
      isFinished ||= chunk.type === 'finish'

      scheduleStreamFlush()
    }

    // Final, unthrottled render with the complete text.
    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = undefined
    }

    // Text the server did not store is a provider failure, unless the user stopped it.
    if (onDiscarded && verdict !== 'stored') {
      putBack(verdict === 'discarded'
        ? getMessageText(parts)
        : undefined)
      return
    }

    const target = resolveStreamingMessage(message)
    target.parts = [...parts]
    target.isStreaming = false

    // Stopped, here or in another tab: less can be stored than was streamed.
    if (!isFinished)
      refetch()
  }
  catch (error) {
    console.error('Failed to send message:', error)

    if (flushTimer) {
      clearTimeout(flushTimer)
      flushTimer = undefined
    }

    if (onDiscarded && verdict !== 'stored') {
      putBack((error as Error).message)
      return
    }

    const target = resolveStreamingMessage(message)
    appendTextPart(parts, `\nError: ${(error as Error).message}`)
    target.parts = [...parts]
    target.isStreaming = false

    // The server took the turn, so it may still be answering, or have finished.
    if (message._id)
      refetch()
  }
  finally {
    delete streamingMessagesMap[streamKey]
    delete activeStreams[streamKey]
  }

  console.log('Stream completed')
}

async function _branchThreadFromMessage({ messageId, lockerKey }: BranchThreadFromMessageArgs) {
  if (Object.keys(streamingMessagesMap).length > 0)
    return toast(ts('chat.toast.busyStreaming'))

  const messagesLte = messages.value.slice(0, messages.value.findIndex(m => m._id === messageId) + 1)

  cachedThreadsMessages[threadIdRef.value] = messages.value

  messages.value = messagesLte

  await branchThreadFromMessage(convex, { messageId, lockerKey })
    .then(({ threadId, lockerKey: branchedLockerKey }) => {
      ignorePathUpdate(() => { threadIdRef.value = threadId })

      // The branch is its own thread with its own key, minted by the server for a guest.
      if (branchedLockerKey)
        setLockerKey(threadId, branchedLockerKey)

      toast(ts('chat.toast.threadBranched'))
    })
}

async function _regenerateMessage({ messageId }: { messageId: string }) {
  if (!canRewriteThread.value)
    return toast.error(ts('chat.toast.notThreadOwner'))

  if (Object.keys(streamingMessagesMap).length > 0)
    return toast(ts('chat.toast.busyStreaming'))

  const message = findMessageById(messageId)
  if (!message)
    return

  // The server reruns the reply's own provider, whatever is selected now.
  const agent = resolveAgent(message, chatContext.agentsSettings.value, chatContext.hostedProvider.value)
  if (isMissingApiKey(agent))
    return toast.error(ts('chat.toast.missingApiKey', { provider: agent.provider }))

  const previous = { parts: message.parts, isStreaming: message.isStreaming }

  // The reply stays in the list and is cleared in place: removing it would orphan the object
  // the stream writes into (the stream resolves its target by id through `messages`), so the
  // regenerated text would never render.
  Object.assign(message, { parts: [], isStreaming: true, streamId: undefined })

  await streamToMessage({
    message,
    agent,
    regenerateMessageId: messageId,
    onDiscarded: () => { Object.assign(message, previous) },
  })
}

/**
 * Rewrites a sent user message and regenerates the answer to it.
 *
 * The server drops every message that followed the edited one, because those were answering
 * the old text; the client mirrors that immediately so the thread does not briefly show the
 * new question beside the stale answers.
 */
async function _editMessage({ messageId, content }: { messageId: string, content: string }) {
  if (!canRewriteThread.value)
    return toast.error(ts('chat.toast.notThreadOwner'))

  if (Object.keys(streamingMessagesMap).length > 0)
    return toast(ts('chat.toast.busyStreaming'))

  const message = findMessageById(messageId)
  if (!message || message.role !== 'user')
    return

  const index = messages.value.indexOf(message)
  if (index === -1)
    return

  const agent = chatContext.activeAgent.value
  if (isMissingApiKey(agent))
    return toast.error(ts('chat.toast.missingApiKey', { provider: agent.provider }))

  const previousMessages = messages.value
  const previousParts = message.parts

  const streamId = `stream-${Date.now()}_${randomStr(4)}`
  const targetMessage = {
    id: `assistant-${Date.now()}_${randomStr(4)}`,
    role: 'assistant',
    provider: agent.provider,
    model: agent.model,
    parts: [],
    isStreaming: true,
    streamId,
    threadId: message.threadId,
  } as any as CustomMessage

  // Drop the replies after the edited message and append the new streaming one.
  messages.value = [
    ...messages.value.slice(0, index + 1),
    targetMessage,
  ]
  Object.assign(message, {
    parts: [
      { type: 'text', text: content },
    ],
  })

  await streamToMessage({
    message: targetMessage,
    agent,
    content,
    streamId,
    editMessageId: messageId,
    onDiscarded: () => {
      message.parts = previousParts
      messages.value = previousMessages
    },
  })
}

// Last, because `handleSubmit` needs everything above. The query is gone before sending: opening the
// new thread also navigates, and would otherwise carry it along to be sent again on reload.
const router = useRouter()
const sendMessageRef = useRouteQuery<string | undefined>('sendMessage')
whenever(
  sendMessageRef,
  async (input) => {
    await router.replace({
      query: { ...router.currentRoute.value.query, sendMessage: undefined },
    })
    await handleSubmit({ input })
  },
  { immediate: true },
)

function doScrollBottom({ smooth = true, maybe = false, tries = 0, lastScrollTop = 0 } = {}) {
  if (!lenisRef.value)
    return

  const l = lenisRef.value
  const scrollHeight = l.$el.scrollHeight

  // Allow user to try escape the tries
  if (tries && (l.$el.scrollTop < lastScrollTop))
    tries = 0

  if (!maybe)
    l.lenis.direction = 1
  else if (l.lenis.direction !== 1)
    return

  if (scrollHeight !== l.lenis.limit + l.$el.clientHeight) {
    l.lenis.resize()
    ++tries
  }

  smooth
    ? l.lenis.scrollTo(scrollHeight)
    : l.$el.scrollTop = scrollHeight

  lastScrollTop = l.$el.scrollTop

  if (tries > 1) {
    countdown(250, () => {
      sleep(0).then(() => doScrollBottom({
        smooth,
        maybe,
        tries: tries - 1,
        lastScrollTop,
      }))
    }, { key: 'dSB', replace: true })
  }
}
</script>

<template>
  <div class="relative overflow-hidden">
    <VueLenis ref="lenisRef" class="px-4 overflow-y-scroll h-dvh">
      <ChatInterfaceBackground v-bind="{ messages, isFetching }" />
      <div class="mx-auto h-full max-w-full lg:max-w-4xl">
        <div v-if="messages.length" class="relative z-2 space-y-4">
          <div class="pt-6" />

          <ChatMessageCard
            v-for="message of messages" :key="message.id"
            :message
            :can-rewrite="canRewriteThread"
            @branch-off-clicked="_branchThreadFromMessage({
              messageId: message._id,
              lockerKey: getLockerKey(message.threadId),
            })"
            @regenerate-clicked="_regenerateMessage({ messageId: message._id })"
            @edit-submit="(content) => _editMessage({ messageId: message._id, content })"
          />

          <IUIMaybeGlassCard
            v-if="isThreadFrozen"
            class="text-lg tracking-wide font-medium mx-auto p-2 px-7 border flex gap-1 w-fit items-center"
          >
            <div class="i-hugeicons:snow text-primary" />
            <div>{{ $t('chat.thread.frozenWithDescription') }}</div>
          </IUIMaybeGlassCard>

          <div class="pb-40" />
        </div>
      </div>
    </VueLenis>

    <PrompterArea
      v-bind="{ nearTopBottom, lenisRef, streamingMessagesMap, isStreaming, attachments }"
      v-model:chat-input="chatInput"
      @submit="(payload) => handleSubmit(payload)"
      @stop="stopStreaming"
    />

    <TopRightQuickSnacks />
  </div>
</template>
