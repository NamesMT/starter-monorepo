<!-- eslint-disable no-console -->
<script setup lang="ts">
import type { AgentObject, ChatAttachment, ChatPart, ChatReplyError, ChatTokenUsage } from '@local/common/src/chat'
import type { ChatStreamProblem } from '@local/common/src/chatStream'
import type { Id } from 'backend-convex/convex/_generated/dataModel'
import type { ChatAttachmentItem, ChatAttachmentManager } from '#layers/nuxt-layer-chat/app/utils/chat/attachments'
import { chatErrorKey, getMessageText, isViewKey } from '@local/common/src/chat'
import { applyStreamChunk, readStreamMetadata, readStreamProblem, readStreamUsage, readStreamVerdict } from '@local/common/src/chatStream'
import { randomStr } from '@namesmt/utils'
import { useConvexClient } from 'convex-vue'
import { ConvexError } from 'convex/values'
import { VueLenis } from 'lenis/vue'
import { toast } from 'vue-sonner'

const { $auth } = useNuxtApp()
const convex = useConvexClient()
const chatContext = useChatContext()
const { ts } = useI18n()

const router = useRouter()
const threadIdRef = useThreadIdRef()
const { lenisRef, nearTopBottom, scrollToBottom } = useChatScroll()
const {
  messages,
  isFetching,
  isStreaming,
  liveStreams,
  findMessageById,
  requestStop,
  refetch,
  openNewThread,
  openThreadWith,
  removeMessages,
} = useThreadMessages({ threadIdRef, scrollToBottom })

// Text and code are rendered some time after they arrived. Not without a reply: then the reader unfolds something.
useResizeObserver(() => lenisRef.value?.$el.firstElementChild as HTMLElement | undefined, () => {
  if (isStreaming.value)
    scrollToBottom({ maybe: true })
})

/** Only new messages are announced to screen readers, not the history of a thread that was just opened. */
const isLogLive = ref(false)
const { start: startLog, stop: stopLog } = useTimeoutFn(() => { isLogLive.value = true }, 1000, { immediate: false })
watchImmediate([threadIdRef, isFetching], ([threadId], [oldThreadId]) => {
  if (threadId !== oldThreadId) {
    stopLog()
    // One created here is not fetched.
    isLogLive.value = !isFetching.value
  }
  if (!isLogLive.value && !isFetching.value)
    startLog()
})

const announcements = useChatAnnouncements({
  threadIdRef,
  messages,
  liveStreams,
  isLive: isLogLive,
})

const isThreadFrozen = computed(() => chatContext.activeThread.value?.frozen)
const lockerKey = useLockerKey(threadIdRef)
/** Opened by a link that only lets others read. */
const isThreadReadOnly = computed(() => {
  const thread = chatContext.activeThread.value
  return !!thread && isViewKey(lockerKey.value) && !isThreadOwner(thread, $auth.user?.id, lockerKey.value)
})
/**
 * Whether this browser may rewrite the thread's history.
 *
 * Mirrors the server rule: edit and regenerate destroy content, so they are owner-only — a
 * share recipient may read and continue a thread but not rewrite it. The server enforces this;
 * hiding the controls keeps the UI from offering an action that will be refused.
 */
const canRewriteThread = computed(() => {
  const thread = chatContext.activeThread.value
  return !!thread && isThreadOwner(thread, $auth.user?.id, lockerKey.value)
})

const attachments = useChatAttachments()
const {
  text: chatInput,
  add: addToDraft,
  takeAlong,
} = useComposerDraft({ threadIdRef, owner: chatContext.apiKeyOwner, attachments })

/** Guards against a second submit while a previous one is still uploading/sending. */
const isSubmitting = ref(false)

interface UnsentMessage {
  threadId: string
  text: string
  files: ChatAttachmentItem[]
}
/** Messages on their way back to the draft of their thread. */
const unsent: UnsentMessage[] = []

/** Not during a submit, which would send or clear them. */
function returnToDraft(...unsentMessages: UnsentMessage[]) {
  unsent.push(...unsentMessages)
  if (isSubmitting.value)
    return

  for (const { threadId, ...message } of unsent.splice(0))
    addToDraft(threadId, message)
}
watch(isSubmitting, () => returnToDraft())

/** Whether a reply of the open thread is being written. One of a thread that was just left can still be live too. */
const isReplying = computed(() => [...liveStreams].some(({ message }) => message.threadId === threadIdRef.value))

/** The text of a message sent while a reply runs. It is of the open thread, and goes when the reply ends. */
const waitingText = ref<string>()
const waitingFiles = useChatAttachments()
/** Until its request goes out. `handleSubmit` has it, and gives it back if it cannot be sent. */
let sendingWaiting: { threadId: string, text: string } | undefined
const waiting = computed(() => waitingText.value === undefined
  ? undefined
  : { text: waitingText.value, files: waitingFiles.items.value })

/** There is only one, so another message is added to it. */
function waitForReply(input: string) {
  // The files of the last one are still on their way.
  if (isSubmitting.value)
    return

  waitingText.value = restoreDraft(waitingText.value ?? '', input.trim())
  waitingFiles.restore(attachments.takeAll())
  chatInput.value = ''
}

async function sendWaiting({ isAutomatic = false } = {}) {
  if (sendingWaiting)
    return

  const text = waitingText.value ?? ''
  sendingWaiting = { threadId: threadIdRef.value, text }
  try {
    // Shown until it is in the list, as its files can take a while.
    await handleSubmit({ input: text, files: waitingFiles, isAutomatic })
  }
  finally {
    waitingText.value = undefined
    sendingWaiting = undefined
  }
}

function returnWaiting(threadId = threadIdRef.value) {
  if (!waiting.value || sendingWaiting)
    return

  const text = waitingText.value!
  waitingText.value = undefined
  returnToDraft({
    threadId,
    text,
    files: waitingFiles.takeAll(),
  })
}

function removeWaiting() {
  waitingText.value = undefined
  waitingFiles.clear()
}

watch(() => waiting.value && !isReplying.value && !isSubmitting.value, (isDue) => {
  if (!isDue)
    return

  const reply = messages.value.findLast(message => message.role === 'assistant')
  if (reply && isReplyCutShort(reply))
    returnWaiting()
  else
    sendWaiting({ isAutomatic: true })
})

// At once, before it could go to another thread or person.
watch([chatContext.apiKeyOwner, threadIdRef], ([owner], [oldOwner, oldThreadId]) => {
  if (owner !== oldOwner && oldOwner?.startsWith('account:')) {
    const { threadId, text } = sendingWaiting ?? { threadId: oldThreadId, text: waitingText.value ?? '' }
    writeDraft(oldOwner, threadId, restoreDraft(text, readDraft(oldOwner, threadId)))
    removeWaiting()
  }
  else if (sendingWaiting) {
    waitingText.value = undefined
  }
  else {
    returnWaiting(oldThreadId)
  }
}, { flush: 'sync' })
useEventListener('pagehide', () => {
  if (sendingWaiting)
    addToDraft(sendingWaiting.threadId, { text: sendingWaiting.text, files: [] })
  else
    returnWaiting()
})

/** Why no thread could be made. */
function threadErrorText(error: unknown) {
  if (error instanceof ConvexError && error.data?.kind === 'RateLimited') {
    return ts('chat.toast.rateLimited', {
      seconds: Math.ceil(error.data.retryAfter / 1000),
    })
  }
  return getConvexErrorMessage(error as Error)
}

/** Whether a thread was created, and opened by `open`. */
async function startThread(title: string, open: (openThread: () => void) => void) {
  try {
    const { threadId, lockerKey } = await createNewThread(convex, { title })

    // A guest's key is minted server-side; keep it so this browser can return to the thread.
    if (lockerKey)
      setLockerKey(threadId, lockerKey)
    open(() => openNewThread(threadId))

    // Asynchronously generates a new initial thread title
    generateThreadTitle(convex, { threadId, lockerKey })
    return true
  }
  catch (error) {
    console.error('Failed to create a thread:', error)
    toast.error(threadErrorText(error))
    return false
  }
}

interface HandleSubmitArgs {
  input: string
  /** Only for a message that is not in the composer: its own. */
  files?: ChatAttachmentManager
  /** Sent without the person doing something now, so what they read stays in place. */
  isAutomatic?: boolean
}
async function handleSubmit({ input, files = attachments, isAutomatic = false }: HandleSubmitArgs) {
  const userInput = input.trim()
  const hasAttachments = files.hasAttachments.value
  if (!userInput && !hasAttachments)
    return

  const isFromComposer = files === attachments
  let threadId = threadIdRef.value
  /** A message from elsewhere goes to the composer when it cannot be sent. One from there just stays. */
  function keep() {
    if (!isFromComposer) {
      returnToDraft({
        threadId,
        text: userInput,
        files: files.takeAll(),
      })
    }
  }

  /** The composer keeps what it is sending when the thread changes for it. */
  function open<T>(openThread: () => T) {
    return isFromComposer
      ? takeAlong(threadId || '', openThread)
      : openThread()
  }

  if (isSubmitting.value)
    return keep()

  const limitError = files.getLimitError()
  if (limitError) {
    toast.error(limitError)
    return keep()
  }

  if (isAgentRefused(chatContext.activeAgent.value))
    return keep()

  isSubmitting.value = true

  try {
    const isClosed = isThreadFrozen.value || isThreadReadOnly.value
    if (isClosed) {
      await until(isFetching).toBe(false, { timeout: 5000 })
      if (isFetching.value || threadIdRef.value !== threadId)
        return keep()
    }

    // Only a branch of such a thread can take new messages, or a new thread if there is nothing to branch.
    const lastStored = messages.value.findLast(message => message._id)
    if (isClosed && lastStored && !await _branchThreadFromMessage(lastStored, open))
      return keep()

    if ((!threadIdRef.value || (isClosed && !lastStored)) && !await startThread(userInput || files.items.value[0]?.name || 'New chat', open))
      return keep()

    const currentThreadId = threadIdRef.value as Id<'threads'>
    threadId = currentThreadId

    // Upload staged attachments first, so the composer can show real progress and the
    // chat request only carries lightweight storage references.
    let uploadedAttachments: ChatAttachment[] = []
    if (hasAttachments) {
      try {
        uploadedAttachments = await files.uploadAll({
          convex,
          threadId: currentThreadId,
          lockerKey: getLockerKey(currentThreadId),
        })
      }
      catch (error) {
        toast.error(ts('chat.toast.attachmentsUploadFailed'))
        console.error('Failed to upload attachments:', error)
        return keep()
      }
    }

    // The first fetch of a thread replaces the list, and would take this turn with it.
    await until(isFetching).toBe(false, { timeout: 5000 })

    // Another thread was opened meanwhile. The message stays in the draft of its own, unsent.
    if (threadIdRef.value !== currentThreadId)
      return keep()

    // Hand the staged items to the optimistic message. `takeAll` deliberately keeps the
    // local preview object URLs alive (they are revoked later, once the server-provided
    // URLs replace them) instead of revoking them here.
    const takenAttachments = files.takeAll()
    const optimisticAttachments = takenAttachments.map(item => ({
      storageId: item.storageId!,
      name: item.name,
      type: item.type,
      size: item.size,
      url: item.previewUrl ?? null,
    }))

    // Optimistically add the messages
    const userMessage = reactive({
      id: `user-${Date.now()}_${randomStr(4)}`,
      role: 'user',
      parts: [
        { type: 'text', text: userInput },
      ],
      context: {
        from: getChatNickname(),
      },
      attachments: optimisticAttachments,
    }) as any as CustomMessage
    const agent = chatContext.activeAgent.value
    const reply = newReply(agent, currentThreadId)

    messages.value.push(userMessage)
    messages.value.push(reply)

    if (isFromComposer)
      chatInput.value = ''

    nextTick(() => { scrollToBottom({ tries: 2, maybe: isAutomatic }) })

    streamToMessage({
      message: reply,
      agent,
      userMessage,
      content: userInput,
      attachments: uploadedAttachments,
      streamId: reply.streamId,
      onRefused: () => {
        removeMessages(currentThreadId, [userMessage.id, reply.id])
        returnToDraft({ threadId: currentThreadId, text: userInput, files: takenAttachments })
      },
    })
  }
  finally {
    isSubmitting.value = false
  }
}

interface StreamToMessageArgs {
  message: CustomMessage
  agent: AgentObject
  /** The optimistic user message, reconciled with its server id from stream metadata. */
  userMessage?: CustomMessage
  content?: string
  attachments?: ChatAttachment[]
  streamId?: string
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
  return (message._id && messages.value.find(m => m._id === message._id))
    || (message.streamId && messages.value.find(m => m.streamId === message.streamId))
    || message
}

async function stopStreaming() {
  returnWaiting()
  await Promise.all([...liveStreams].map(stream => stream.stop?.()))
}

async function streamToMessage({ message, agent, userMessage, content, attachments, streamId, regenerateMessageId, editMessageId, onDiscarded, onRefused }: StreamToMessageArgs) {
  const parts: ChatPart[] = []
  let verdict: ReturnType<typeof readStreamVerdict>
  const problem: ChatStreamProblem = {}
  let usage: ChatTokenUsage | undefined
  let stopped = false
  let isFinished = false
  const currentThreadId = threadIdRef.value
  const live: LiveStream = { message }

  // Re-parsing the whole markdown (including shiki-highlighted code) on every token is
  // what made long streams janky. The interval grows with the message, so that the
  // per-flush render cost stays bounded.
  const flusher = createFlusher(() => {
    // A fresh array each flush: `parts` is mutated in place as tokens arrive, and Vue only
    // tracks the assignment, so handing it the same array again would render nothing.
    resolveStreamingMessage(message).parts = [...parts]
    nextTick(() => { scrollToBottom({ maybe: true }) })
  }, () => Math.min(250, 60 + Math.floor(getMessageText(parts).length / 120)))

  /** Undoes the optimistic changes of a regenerate or edit, then lets the server's version win. */
  function putBack(reason?: string, description?: string) {
    live.isDropped = true
    if (reason?.trim() && !stopped)
      toast.error(reason.trim(), { description })

    // After switching thread, `messages` belongs to another one; coming back refetches this one.
    if (currentThreadId === threadIdRef.value) {
      onDiscarded?.()
      refetchOnceSettled()
    }
  }

  /** After this stream has settled: the merge skips a live one. */
  function refetchOnceSettled() {
    nextTick(() => {
      if (currentThreadId === threadIdRef.value)
        refetch()
    })
  }

  liveStreams.add(live)

  try {
    const { response, abortController } = await postChatStream({
      threadId: currentThreadId as Id<'threads'>,
      ...agent,
      attachmentAccept: agent.modelSettings?.attachments,
      personalContext: chatContext.agentsSettings.value.personalContext,
      content,
      attachments,
      streamId,
      regenerateMessageId,
      editMessageId,
    })

    live.stop = async () => {
      stopped = true
      live.isDropped = true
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
    }

    if (!response.ok) {
      const errorText = await response.text()

      // 503: saved keys cannot be used right now, and nothing was written.
      if (response.status < 500 || response.status === 503) {
        const reason = chatErrorMessage(errorText)
        if (!onRefused)
          throw new Error(reason)

        toast.error(reason)
        // First, as the refused one was written before it.
        returnWaiting()
        onRefused()
        return
      }

      throw new Error(`API Error: ${response.status} ${response.statusText} - ${errorText}`)
    }

    if (!response.body) {
      throw new Error('Response body is null')
    }

    message.isStreaming = true

    // Accumulated here, so switching the resolved target (e.g. after a server
    // reconciliation) never loses already-streamed text. Parts are built with the same
    // helpers the server uses, so the optimistic view matches what gets persisted.
    for await (const chunk of readChatStream(response.body)) {
      if (currentThreadId !== threadIdRef.value) {
        console.warn('User changed thread, stopping stream...')
        abortController.abort()
        break
      }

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
      Object.assign(problem, readStreamProblem(chunk))
      usage = readStreamUsage(chunk) ?? usage
      isFinished ||= chunk.type === 'finish'

      flusher.schedule()
    }

    flusher.cancel()

    if (onDiscarded && verdict !== 'stored') {
      if (problem.error) {
        putBack(ts(chatErrorKey(problem.error)), problem.error.detail)
      }
      else {
        putBack(problem.cutOff
          ? ts('chat.message.cutOff')
          : undefined)
      }
      return
    }

    // Final, unthrottled render with the complete text.
    Object.assign(resolveStreamingMessage(message), {
      parts: [...parts],
      isStreaming: false,
      error: stopped
        ? undefined
        : problem.error,
      cutOff: problem.cutOff,
      usage,
    })
    nextTick(() => { scrollToBottom({ maybe: true, tries: 6 }) })

    // Stopped, here or in another tab: less can be stored than was streamed.
    if (!isFinished)
      refetchOnceSettled()
  }
  catch (error) {
    problem.error ??= { code: 'unknown' }
    console.error('Failed to send message:', error)
    flusher.cancel()

    if (onDiscarded && verdict !== 'stored') {
      putBack((error as Error).message)
      return
    }

    Object.assign(resolveStreamingMessage(message), {
      parts: [...parts],
      isStreaming: false,
      error: { code: 'unknown', detail: (error as Error).message } satisfies ChatReplyError,
    })

    // The server took the turn, so it may still be answering, or have finished.
    if (message._id)
      refetchOnceSettled()
  }
  finally {
    // The waiting message may depend on this reply, so its writer decides.
    if ((problem.error || problem.cutOff || !isFinished || verdict === 'discarded') && currentThreadId === threadIdRef.value)
      returnWaiting()
    liveStreams.delete(live)
  }
}

/** Whether the branch was made, and opened by `open`. */
async function _branchThreadFromMessage(message: CustomMessage, open = (openThread: () => Promise<void>) => openThread()) {
  if (isReplying.value) {
    toast(ts('chat.toast.busyStreaming'))
    return false
  }

  const shown = messages.value.slice(0, messages.value.indexOf(message) + 1)

  try {
    const { threadId, lockerKey } = await branchThreadFromMessage(convex, {
      messageId: message._id,
      lockerKey: getLockerKey(threadIdRef.value),
    })

    // The branch is its own thread with its own key, minted by the server for a guest.
    if (lockerKey)
      setLockerKey(threadId, lockerKey)

    // A shared link's key is not the branch's.
    await router.replace({
      query: { ...router.currentRoute.value.query, lockerKey: undefined },
    })
    await open(() => openThreadWith(threadId, shown))

    toast(ts('chat.toast.threadBranched'))
    return true
  }
  catch (error) {
    console.error('Failed to branch the thread:', error)
    toast.error(threadErrorText(error))
    return false
  }
}

/** Says why the agent cannot be called, if so. */
function isAgentRefused(agent: ResolvedAgent) {
  const problem = agentProblem(agent)
  if (problem === 'missingApiKey' && !chatContext.apiKeyOwner.value) {
    toast.error(ts('chat.keys.unknownAccount'))
  }
  else if (problem) {
    toast.error(ts(`chat.toast.${problem}`, {
      provider: agent.custom
        ? customProviderName(agent.custom, ts('chat.provider.custom'))
        : agent.provider,
    }))
  }
  return !!problem
}

async function _regenerateMessage({ messageId }: { messageId: string }) {
  if (!canRewriteThread.value)
    return toast.error(ts('chat.toast.notThreadOwner'))

  if (isReplying.value)
    return toast(ts('chat.toast.busyStreaming'))

  const message = findMessageById(messageId)
  if (!message)
    return

  // The server reruns the reply's own provider, whatever is selected now.
  const agent = resolveAgent(message, chatContext.agentsSettings.value, chatContext.hostedProvider.value, chatContext.apiKeys.value)
  if (isAgentRefused(agent))
    return

  const previous = { parts: message.parts, isStreaming: message.isStreaming, stoppedStreamId: message.stoppedStreamId }

  // The reply stays in the list and is cleared in place: removing it would orphan the object
  // the stream writes into (the stream resolves its target by id through `messages`), so the
  // regenerated text would never render.
  Object.assign(message, {
    parts: [],
    isStreaming: true,
    streamId: undefined,
    stoppedStreamId: undefined,
  })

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
async function _editMessage({ messageId, content, setEditing }: { messageId: string, content: string, setEditing: (isEditing: boolean) => void }) {
  if (!canRewriteThread.value)
    return toast.error(ts('chat.toast.notThreadOwner'))

  if (isReplying.value)
    return toast(ts('chat.toast.busyStreaming'))

  const message = findMessageById(messageId)
  if (!message || message.role !== 'user')
    return

  const agent = chatContext.activeAgent.value
  if (isAgentRefused(agent))
    return

  setEditing(false)
  const previousMessages = messages.value
  const previousParts = message.parts
  const reply = newReply(agent, threadIdRef.value)

  // Drop the replies after the edited message and append the new streaming one.
  messages.value = [
    ...messages.value.slice(0, messages.value.indexOf(message) + 1),
    reply,
  ]
  Object.assign(message, {
    parts: [
      { type: 'text', text: content },
    ],
  })

  await streamToMessage({
    message: reply,
    agent,
    content,
    streamId: reply.streamId,
    editMessageId: messageId,
    onDiscarded: () => {
      message.parts = previousParts
      messages.value = previousMessages
      setEditing(true)
    },
  })
}

// Last, because `handleSubmit` needs everything above.
const queuedMessage = useQueuedMessage()
const queuedFiles = useChatAttachments()
whenever(queuedMessage, (input) => {
  queuedMessage.value = ''
  handleSubmit({ input, files: queuedFiles })
}, { immediate: true })

// Any site can link here, so the visitor sends it.
const sendMessageRef = useRouteQuery<string | undefined>('sendMessage')
whenever(sendMessageRef, (input) => {
  chatInput.value = restoreDraft(String(input), chatInput.value)
  sendMessageRef.value = undefined
}, { immediate: true })
</script>

<template>
  <div class="relative overflow-hidden">
    <h1 class="sr-only">
      {{ chatContext.activeThread.value?.title ?? $t('chat.sidebar.newChat') }}
    </h1>
    <div aria-live="polite" class="sr-only">
      <p v-for="{ id, text } of announcements" :key="id">
        {{ text }}
      </p>
    </div>

    <VueLenis ref="lenisRef" class="px-4 overflow-y-scroll h-dvh">
      <ChatInterfaceBackground v-bind="{ messages, isFetching }" />
      <div class="mx-auto h-full max-w-full lg:max-w-3xl">
        <div
          v-if="messages.length" class="relative z-2 space-y-6"
          role="log" :aria-label="$ts('pages.chat.title')" aria-live="off"
        >
          <div class="pt-6" />

          <ChatMessageCard
            v-for="message of messages" :key="message.id"
            :message
            :can-rewrite="canRewriteThread"
            @branch-off-clicked="_branchThreadFromMessage(message)"
            @regenerate-clicked="_regenerateMessage({ messageId: message._id })"
            @edit-submit="(content, setEditing) => _editMessage({ messageId: message._id, content, setEditing })"
          />

          <IUIMaybeGlassCard
            v-if="isThreadFrozen || isThreadReadOnly"
            class="text-sm font-medium mx-auto px-4 py-2 border flex gap-2 w-fit items-center"
          >
            <div class="text-primary shrink-0" :class="isThreadReadOnly ? 'i-hugeicons:view' : 'i-hugeicons:snow'" />
            <div>{{ isThreadReadOnly ? $t('chat.thread.readOnly') : $t('chat.thread.frozenWithDescription') }}</div>
          </IUIMaybeGlassCard>

          <div class="pb-48" />
        </div>
      </div>
    </VueLenis>

    <PrompterArea
      v-bind="{ nearTopBottom, lenisRef, attachments, waiting, isSubmitting }"
      v-model:chat-input="chatInput"
      :is-streaming="isReplying"
      :can-stop="!isThreadReadOnly"
      @submit="(payload) => isReplying ? waitForReply(payload.input) : handleSubmit(payload)"
      @edit-waiting="returnWaiting()"
      @remove-waiting="removeWaiting"
      @send-waiting="sendWaiting()"
      @stop="stopStreaming"
      @scroll-to-bottom="scrollToBottom()"
    />

    <TopRightQuickSnacks />
  </div>
</template>
