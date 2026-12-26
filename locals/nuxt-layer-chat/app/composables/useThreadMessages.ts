import type { Doc, Id } from 'backend-convex/convex/_generated/dataModel'
import type { ScrollToBottomOptions } from './useChatScroll'
import { objectPick } from '@namesmt/utils'
import { api } from 'backend-convex/convex/_generated/api'
import { useConvexClient } from 'convex-vue'
import { ConvexError } from 'convex/values'
import { debounce } from 'kontroll'
import { toast } from 'vue-sonner'

/** A reply being written, streamed to this tab or followed through the database. */
export interface LiveStream {
  message: CustomMessage
  stop?: () => Promise<void>
}

export interface UseThreadMessagesArgs {
  threadIdRef: Ref<string>
  scrollToBottom: (options?: ScrollToBottomOptions) => void
}

/** The messages of the open thread, kept in step with the server. */
export function useThreadMessages({ threadIdRef, scrollToBottom }: UseThreadMessagesArgs) {
  const convex = useConvexClient()
  const chatContext = useChatContext()
  const { ts } = useI18n()

  const messages = ref<CustomMessage[]>([])
  const cachedMessages: { [threadId: string]: CustomMessage[] } = {}
  const isFetching = ref(false)
  const fetchKey = ref(0)
  /** Makes the next fetch also remove messages the server no longer has. */
  let dropMissingNext = false

  const liveStreams = shallowReactive(new Set<LiveStream>())
  /** True while a reply of the thread is still being written. */
  const isStreaming = computed(() => liveStreams.size > 0)

  /**
   * Finds a message by either identifier.
   *
   * `id` starts as a local placeholder and `_id` only arrives with the stream metadata, so a
   * caller holding one of them (a handler gets `_id`, a list key uses `id`) must not miss the
   * message it means.
   */
  function findMessageById(id: string): CustomMessage | undefined {
    return messages.value.find(message => message.id === id || message._id === id)
  }

  function isLive({ id, _id }: CustomMessage) {
    return [...liveStreams].some(({ message }) => message.id === id || (!!_id && message._id === _id))
  }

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
        if (isLive(existing))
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

  async function requestStop(messageId: Id<'messages'>, threadId: string) {
    await convex.mutation(api.messages.requestStop, {
      messageId,
      lockerKey: getLockerKey(threadId),
    })
  }

  /** Ends each follower, by message id. */
  const followers = new Map<string, () => void>()

  function endFollowers() {
    for (const end of followers.values())
      end()
  }

  /**
   * Follows a reply this tab does not stream itself: one found unfinished, or one whose last save is
   * still to come. A stop closes a reply before that save, which clears `stoppedStreamId`.
   */
  function followMessage(followed: CustomMessage, threadId: string) {
    const messageId = followed._id
    if (followers.has(messageId) || isLive(followed))
      return

    const live: LiveStream = {
      message: followed,
      stop: () => requestStop(messageId, threadId).catch(error => console.warn('Stop request failed:', error)),
    }
    if (followed.isStreaming)
      liveStreams.add(live)

    let lastSaveTimeout: ReturnType<typeof setTimeout> | undefined

    // Convex never calls back before `onUpdate` has returned.
    const unsubscribe = convex.onUpdate(
      api.messages.get,
      {
        messageId,
        lockerKey: getLockerKey(threadId),
      },
      (stored) => {
        liveStreams.delete(live)
        clearTimeout(lastSaveTimeout)

        // Looked up each time, as a fetch may have replaced the object. A regenerate started here
        // makes it live again, and then its own stream writes to it.
        const message = findMessageById(messageId)
        if (!message || isLive(message))
          return end()

        Object.assign(message, objectPick(customMessageTransform(stored), [
          'parts',
          'error',
          'cutOff',
          'context',
          'isStreaming',
          'stoppedStreamId',
        ]))
        nextTick(() => { scrollToBottom({ maybe: true }) })

        if (stored.isStreaming)
          liveStreams.add(live)
        else if (stored.stoppedStreamId)
          // The save may never come, when its action died.
          lastSaveTimeout = setTimeout(end, 10_000)
        else
          end()
      },
      (error) => {
        console.warn('Cannot follow the reply:', error)
        end()

        const message = findMessageById(messageId)
        if (message)
          message.isStreaming = false

        // The message or thread is gone, or its key was replaced. Any other error could come back forever.
        if (error instanceof ConvexError)
          fetchSoon({ dropMissing: true })
      },
    )

    function end() {
      liveStreams.delete(live)
      clearTimeout(lastSaveTimeout)
      followers.delete(messageId)
      unsubscribe()
    }
    followers.set(messageId, end)
  }

  function refetch() {
    dropMissingNext = true
    ++fetchKey.value
  }

  function fetchSoon({ dropMissing = false } = {}) {
    dropMissingNext ||= dropMissing
    debounce(100, () => { ++fetchKey.value }, { key: 'fetchMessages' })
  }

  // Fetch messages as needed and follow unfinished replies
  const { ignoreUpdates } = watchIgnorable(
    [threadIdRef, fetchKey],
    async ([threadId], [oldThreadId]) => {
      if (threadId !== oldThreadId)
        endFollowers()

      if (oldThreadId)
        cachedMessages[oldThreadId] = messages.value

      messages.value = cachedMessages[threadId as string] ?? []

      const droppable = dropMissingNext
        ? settledIds(messages.value)
        : new Set<string>()
      dropMissingNext = false

      nextTick(() => { scrollToBottom({ smooth: false, maybe: true }) })

      isFetching.value = !!threadId
      if (!threadId)
        return

      let stored: Doc<'messages'>[]
      try {
        stored = await convex.query(api.messages.listByThread, {
          threadId: threadId as Id<'threads'>,
          lockerKey: getLockerKey(threadId),
        })
      }
      catch (error) {
        console.error('Failed to fetch messages:', error)
        if (threadIdRef.value === threadId) {
          messages.value = []
          isFetching.value = false
        }

        // If the owner have deleted the thread, remove it locally
        // (or the demo crons cleaned it)
        const reason = getConvexErrorMessage(error as Error)
        if (reason === 'Thread not found') {
          toast.error(ts('chat.toast.threadRemovedExternal'))

          const foundAt = chatContext.threads.value.findIndex(t => t._id === threadId)
          if (foundAt !== -1)
            chatContext.threads.value.splice(foundAt, 1)
        }
        else if (reason === 'You are not authorized to view this thread') {
          toast.error(ts('chat.toast.threadRefused'))
        }
        return
      }

      // Another thread was opened meanwhile.
      if (threadIdRef.value !== threadId)
        return

      isFetching.value = false
      if (threadId === oldThreadId) {
        messages.value = withoutMissing(messages.value, stored, droppable)
        adoptStoredTurn(messages.value, stored)
        mergeServerMessages(stored)
      }
      else {
        messages.value = stored.map(customMessageTransform)
        nextTick(() => scrollToBottom({ tries: 6 }))
      }

      for (const message of messages.value) {
        if (message._id && ((message.isStreaming && message.streamId) || message.stoppedStreamId))
          followMessage(message, threadId)
      }
    },
    { immediate: true },
  )

  // Also checked when a stream ends: one that outlived a thread switch no longer writes to the list.
  const latestMessageId = ref<string | null>(null)
  watch([latestMessageId, isStreaming], () => {
    // Waits a moment, so a message sent from here has its id by then.
    debounce(100, () => {
      if (!isStreaming.value && latestMessageId.value && !findMessageById(latestMessageId.value))
        refetch()
    }, { key: 'latestMessage' })
  })

  // Efficient concurrent syncing support using counter Query.
  let unsubscribeThread: (() => void) | undefined
  watchImmediate([
    threadIdRef,
    useLockerKey(threadIdRef),
  ], ([threadId, lockerKey]) => {
    unsubscribeThread?.()
    unsubscribeThread = undefined
    latestMessageId.value = null

    if (!threadId)
      return

    const args = { threadId: threadId as Id<'threads'>, lockerKey }
    const unsubscribeLatest = convex.onUpdate(
      api.messages.latestIdByThread,
      args,
      (id) => { latestMessageId.value = id },
      error => console.warn('Cannot follow the latest message:', error),
    )
    const unsubscribeCount = convex.onUpdate(
      api.messages.countByThread,
      args,
      (count) => {
        // Fewer than stored here: an edit dropped the messages that followed it.
        const isShrunk = !isStreaming.value && count < messages.value.filter(message => message._id).length
        if (isShrunk || count > messages.value.length)
          fetchSoon({ dropMissing: isShrunk })
      },
      error => console.warn('Cannot follow the message count:', error),
    )
    unsubscribeThread = () => {
      unsubscribeLatest()
      unsubscribeCount()
    }
  })

  onScopeDispose(() => {
    unsubscribeThread?.()
    endFollowers()
  })

  /** Opens a thread that was just created, so there is nothing to fetch. */
  function openNewThread(threadId: string) {
    ignoreUpdates(() => { threadIdRef.value = threadId })
  }

  /** Opens another thread, showing these messages until its own are fetched. */
  async function openThreadWith(threadId: string, shown: CustomMessage[]) {
    cachedMessages[threadId] = shown
    threadIdRef.value = threadId
    await nextTick()
  }

  /** Removes messages by their local `id`, also when another thread is open by now. */
  function removeMessages(threadId: string, ids: string[]) {
    const without = (list: CustomMessage[] = []) => list.filter(message => !ids.includes(message.id))
    messages.value = without(messages.value)
    cachedMessages[threadId] = without(cachedMessages[threadId])
  }

  return {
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
  }
}
