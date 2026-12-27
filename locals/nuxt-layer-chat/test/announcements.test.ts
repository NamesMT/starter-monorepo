import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { toSpokenText } from '../app/utils/chat/announcements'

describe('toSpokenText', () => {
  it('says the text without the signs of Markdown, and names code', () => {
    expect(toSpokenText([
      '# Title',
      'Some **bold** text with `code` and a [link](https://example.com).',
      '```ts',
      'const secret = 1',
      '```',
      '- one',
      '- two',
      '',
      '| a | b |',
      '|---|---|',
      '| 1 | 2 |',
    ].join('\n'), 'Code')).toBe('Title Some bold text with code and a link. Code. one two a b 1 2')
  })

  it('keeps signs that are part of the text', () => {
    expect(toSpokenText('if x<y and z>w, `Array<string>` or `<div>`<br>', 'Code')).toBe('if x<y and z>w, Array<string> or <div>')
    expect(toSpokenText('2 * 3 < 7, snake_case and -5', 'Code')).toBe('2 * 3 < 7, snake_case and -5')
  })

  it('leaves out code in lists and with longer fences, and all of an address', () => {
    expect(toSpokenText('1. a\n    ```js\n    secret\n    ```\n2. b', 'Code')).toBe('1. a Code. 2. b')
    expect(toSpokenText('````md\n```js\nx\n```\n````\nend', 'Code')).toBe('Code. end')
    expect(toSpokenText('[Foo](https://a.test/Foo_(bar)) and [b](https://b.test "title")', 'Code')).toBe('Foo and b')
  })

  it('leaves out code that is not closed', () => {
    expect(toSpokenText('See:\n```\nnever ends', 'Code')).toBe('See: Code.')
  })

  it('stops a long text after a word', () => {
    const spoken = toSpokenText('word '.repeat(1000), 'Code')
    expect(spoken.length).toBeLessThanOrEqual(501)
    expect(spoken).toMatch(/word…$/)
  })
})

describe('useChatAnnouncements', () => {
  beforeEach(() => {
    for (const name of ['ref', 'watch', 'onScopeDispose'] as const)
      vi.stubGlobal(name, vue[name])
    vi.stubGlobal('useI18n', () => ({
      ts: (key: string) => key,
    }))
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  function reply(extra: object = {}) {
    return vue.reactive({
      id: 'r',
      _id: 'r',
      threadId: 't',
      role: 'assistant',
      isStreaming: true,
      parts: [
        { type: 'text', text: 'Hi' },
      ],
      ...extra,
    }) as any
  }

  async function start() {
    const { useChatAnnouncements } = await import('../app/composables/useChatAnnouncements')
    const liveStreams = vue.shallowReactive(new Set<any>())
    const messages = vue.ref<any[]>([])
    const threadIdRef = vue.ref('t')
    const isLive = vue.ref(true)
    let announcements!: vue.Ref<{ text: string }[]>
    mount({
      setup() {
        announcements = useChatAnnouncements({
          threadIdRef,
          messages,
          liveStreams,
          isLive,
        })
        return () => null
      },
    })
    return {
      liveStreams,
      messages,
      threadIdRef,
      isLive,
      texts: () => announcements.value.map(({ text }) => text),
    }
  }

  it('says that a reply is written, then the whole reply once, and forgets both', async () => {
    vi.useFakeTimers()
    const { liveStreams, messages, texts } = await start()
    const message = reply()
    const live = { message }
    messages.value.push(message)
    liveStreams.add(live)
    await vue.nextTick()
    expect(texts()).toEqual(['generating'])

    message.parts = [
      { type: 'text', text: 'Hi there' },
    ]
    await vue.nextTick()
    // A followed reply leaves and returns with each update.
    liveStreams.delete(live)
    liveStreams.add(live)
    await vue.nextTick()
    expect(texts()).toEqual(['generating'])

    message.isStreaming = false
    liveStreams.delete(live)
    await vue.nextTick()
    expect(texts()).toEqual(['generating', 'pages.chat.aiLabel: Hi there'])

    vi.advanceTimersByTime(10_000)
    expect(texts()).toEqual([])
  })

  it('says why a reply failed', async () => {
    const { liveStreams, messages, texts } = await start()
    const live = {
      message: reply({
        parts: [],
        isStreaming: false,
        error: { code: 'rateLimited' },
      }),
    }
    messages.value.push(live.message)
    liveStreams.add(live)
    await vue.nextTick()
    liveStreams.delete(live)
    await vue.nextTick()
    expect(texts().at(-1)).toContain('chat.error.rateLimited')
  })

  it.each([
    [
      'was stopped here',
      { isDropped: true },
      {},
      't',
    ],
    [
      'was stopped elsewhere',
      {},
      { stoppedStreamId: 's' },
      't',
    ],
    [
      'is of a thread that was left',
      {},
      {},
      'other',
    ],
  ])('is silent about a reply that %s', async (_name, stream, message, threadId) => {
    const { liveStreams, messages, threadIdRef, texts } = await start()
    const live = {
      message: reply({ isStreaming: false, ...message }),
      ...stream,
    }
    messages.value.push(live.message)
    liveStreams.add(live)
    await vue.nextTick()
    threadIdRef.value = threadId
    liveStreams.delete(live)
    await vue.nextTick()
    expect(texts()).toEqual(['generating'])
  })

  const question = (id: string, extra: object = {}) => reply({
    id,
    _id: id,
    role: 'user',
    isStreaming: false,
    context: { from: 'Ann' },
    ...extra,
  })

  it('says new messages of others, but not the history or one\'s own', async () => {
    const { messages, texts } = await start()
    messages.value = [
      question('old'),
    ]
    await vue.nextTick()
    messages.value.push(question('user-1', { _id: 'mine' }))
    await vue.nextTick()
    expect(texts()).toEqual([])

    messages.value.push(question('new'), question('file', {
      parts: [],
      attachments: [
        { name: 'a.png' },
      ],
    }))
    await vue.nextTick()
    expect(texts()).toEqual(['Ann: Hi', 'Ann: a.png'])
  })

  it('does not repeat messages that leave the list and return, as for a refused edit', async () => {
    const { messages, texts } = await start()
    const all = [
      question('a'),
      question('b'),
    ]
    messages.value = all
    await vue.nextTick()
    messages.value = all.slice(0, 1)
    await vue.nextTick()
    messages.value = all
    await vue.nextTick()
    expect(texts()).toEqual([])
  })

  it('says a reply again that was complete after its connection failed', async () => {
    const { liveStreams, messages, texts } = await start()
    const live = {
      message: reply(),
    }
    messages.value.push(live.message)
    liveStreams.add(live)
    await vue.nextTick()
    Object.assign(live.message, {
      isStreaming: false,
      error: { code: 'unknown' },
    })
    liveStreams.delete(live)
    await vue.nextTick()
    Object.assign(live.message, {
      error: undefined,
      parts: [
        { type: 'text', text: 'All of it' },
      ],
    })
    await vue.nextTick()
    expect(texts()).toEqual(['generating', 'pages.chat.aiLabel: Hi chat.error.unknown', 'pages.chat.aiLabel: All of it'])
  })
})
