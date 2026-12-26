import { afterEach, expect, it, vi } from 'vitest'
import { downloadThreads, threadToMarkdown, toFileName } from '../app/utils/chat/download'

afterEach(() => { vi.restoreAllMocks() })

const ts = (key: string) => key

it('writes the questions and answers, without thinking', () => {
  expect(threadToMarkdown('Trip', [
    {
      role: 'user',
      model: 'm',
      context: { from: 'Ann' },
      parts: [
        { type: 'text', text: 'Where to?' },
      ],
      attachments: [
        { name: 'a [1].png', url: 'https://files.test/a' },
        { name: 'gone.txt', url: null },
      ],
    },
    {
      role: 'assistant',
      model: 'm',
      parts: [
        { type: 'reasoning', text: 'hmm' },
        { type: 'text', text: 'Hà Nội\n' },
      ],
    },
    {
      role: 'assistant',
      model: 'm',
      parts: [],
      error: { code: 'unknown' },
    },
  ], ts)).toBe(`# Trip

## Ann

Where to?

- [a \\[1\\].png](https://files.test/a)
- gone.txt

## pages.chat.aiLabel (m)

Hà Nội

## pages.chat.aiLabel (m)

> chat.error.unknown
`)
})

it('makes a file name of any title', () => {
  expect(toFileName('What is 1/2 : 3?')).toBe('What is 1 2 3')
  expect(toFileName('../..')).toBe('chat')
  expect(toFileName('😀'.repeat(200))).toBe('😀'.repeat(80))
})

it('downloads the threads that can be read, and counts the others', async () => {
  let blob: Blob
  vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => {
    blob = file as Blob
    return 'blob:x'
  })
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const convex = {
    query: async (_query: unknown, { threadId }: { threadId: string }) => {
      if (threadId === 'refused')
        throw new Error('no')
      return [
        {
          _id: 'secret-id',
          role: 'user',
          timestamp: 0,
          parts: [],
          context: { from: 'Ann' },
          provider: 'p',
          model: 'm',
        },
      ]
    },
  }
  const threads = ['a', 'refused'].map(id => ({ _id: id, title: id, timestamp: 0 }))

  expect(await downloadThreads(convex as any, threads as any)).toBe(1)
  expect(click).toHaveBeenCalledOnce()
  expect(JSON.parse(await blob!.text())).toEqual([
    {
      title: 'a',
      updatedAt: '1970-01-01T00:00:00.000Z',
      messages: [
        {
          role: 'user',
          from: 'Ann',
          createdAt: '1970-01-01T00:00:00.000Z',
          parts: [],
        },
      ],
    },
  ])

  click.mockClear()
  expect(await downloadThreads(convex as any, [threads[1]] as any)).toBe(1)
  expect(click).not.toHaveBeenCalled()
})
