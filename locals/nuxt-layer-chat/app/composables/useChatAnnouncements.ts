import type { LiveStream } from './useThreadMessages'
import { chatErrorKey, getMessageText } from '@local/common/src/chat'
import { toSpokenText } from '#layers/nuxt-layer-chat/app/utils/chat/announcements'

/** How long a text stays for screen readers to notice, in milliseconds. */
const ANNOUNCEMENT_MS = 10_000

export interface UseChatAnnouncementsArgs {
  threadIdRef: Ref<string>
  messages: Ref<CustomMessage[]>
  liveStreams: ReadonlySet<LiveStream>
  /** Off while the history of a thread loads, which is not news. */
  isLive: Ref<boolean>
}

/**
 * What a screen reader says about the open thread: that a reply is being written, the reply once it is
 * complete, and messages of others. The list itself is no live region, as one that grows with each token is
 * read in pieces, again and again, or not at all.
 */
export function useChatAnnouncements({ threadIdRef, messages, liveStreams, isLive }: UseChatAnnouncementsArgs) {
  const { ts } = useI18n()
  const announcements = ref<{ id: number, text: string }[]>([])
  const timers = new Set<ReturnType<typeof setTimeout>>()
  let lastId = 0

  function announce(text: string) {
    const id = ++lastId
    announcements.value.push({ id, text })
    const timer = setTimeout(() => {
      timers.delete(timer)
      announcements.value = announcements.value.filter(announcement => announcement.id !== id)
    }, ANNOUNCEMENT_MS)
    timers.add(timer)
  }
  onScopeDispose(() => timers.forEach(clearTimeout))

  function textOf(message: CustomMessage) {
    return toSpokenText(getMessageText(message.parts), ts('chat.message.code'))
      || (message.attachments ?? []).map(({ name }) => name).join(', ')
  }

  function announceMessage(message: CustomMessage) {
    const author = message.role === 'user'
      ? message.context?.from || ts('pages.chat.userLabel')
      : ts('pages.chat.aiLabel')
    const problem = message.error
      ? ts(chatErrorKey(message.error))
      : message.cutOff && ts('chat.message.cutOff')
    announce(`${author}: ${[
      textOf(message),
      problem,
    ].filter(Boolean).join(' ')}`)
  }

  /** Messages that were announced or are no news. A reply can lose its error, when only the connection failed. */
  const known = new Set<string>()
  const keyOf = ({ _id, error }: CustomMessage) => `${_id}${error ? ' failed' : ''}`

  watch(() => ({
    threadId: threadIdRef.value,
    streams: [...liveStreams].filter(({ message }) => message.threadId === threadIdRef.value),
    settled: messages.value.filter(message => message._id && !message.isStreaming).map(message => ({
      message,
      key: keyOf(message),
    })),
  }), ({ threadId, streams, settled }, old) => {
    if (streams.some(stream => !old.streams.includes(stream)))
      announce(ts('generating'))

    for (const { message: { _id, id }, isDropped } of old.streams.filter(stream => !streams.includes(stream))) {
      // Looked up, as a fetch may have replaced the object, or taken it out.
      const message = messages.value.find(message => message.id === id || (!!_id && message._id === _id))
      if (!message || threadId !== old.threadId || message.isStreaming)
        continue
      if (!isDropped && !message.stoppedStreamId)
        announceMessage(message)
      known.add(keyOf(message))
    }

    // Those of others, and a reply that ended while the connection was lost. Not the first ones of a list: its history.
    const isNews = isLive.value && threadId === old.threadId && old.settled.length > 0
    for (const { message, key } of settled) {
      if (known.has(key) || streams.some(stream => stream.message._id === message._id))
        continue
      known.add(key)
      // One written here has another `id` than the server's.
      const isOwn = message.role === 'user' && message.id !== message._id
      if (isNews && !isOwn && !message.stoppedStreamId)
        announceMessage(message)
    }
  })

  return announcements
}
