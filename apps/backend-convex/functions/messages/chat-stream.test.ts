import type { Doc } from '../../convex/_generated/dataModel'
import { getFunctionName } from 'convex/server'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { chatApp } from '../../convex/http/chat'
import { chatErrorHandler } from '../../convex/http/errors'

/**
 * Drives the real HTTP handler against an in-memory `messages` table, so what is asserted is the
 * rows a rejected request leaves behind and the request a provider would receive.
 */

type Message = Doc<'messages'>

function message(id: string, role: Message['role'], text: string, provider = 'openai', model = 'gpt-4o') {
  return { _id: id, threadId: 't1', role, provider, model, parts: [{ type: 'text', text }], timestamp: 0, isStreaming: false } as unknown as Message
}

let rows: Message[]
/** Names of mutations that wrote to `messages`. */
let writes: string[]

const functions: Record<string, (args: any) => unknown> = {
  'threads:get': () => ({ _id: 't1', lockerKey: 'k' }),
  'messages:getById': ({ messageId }) => structuredClone(rows.find(row => row._id === messageId)) ?? null,
  'messages:listByThread': () => structuredClone(rows),
  'messages:isCancelRequested': () => false,
  'messages:internalAdd': (args) => {
    const row = { ...args, _id: `new${rows.length}` }
    rows.push(row)
    return row._id
  },
  'messages:restartStreamingMessage': ({ messageId, streamId }) => {
    Object.assign(rows.find(row => row._id === messageId)!, { parts: [], isStreaming: true, streamId })
  },
  'messages:editUserMessageAndRestart': ({ messageId, parts, ...rest }) => {
    rows = rows.slice(0, rows.findIndex(row => row._id === messageId) + 1)
    rows.at(-1)!.parts = parts
    rows.push({ ...rest, _id: 'edited', threadId: 't1', role: 'assistant', parts: [], isStreaming: true } as unknown as Message)
    return 'edited'
  },
  'messages:updateStreamingMessage': ({ messageId, parts }) => {
    rows.find(row => row._id === messageId)!.parts = parts
  },
  'messages:finishStreaming': ({ streamId, parts }) => {
    const row = rows.find(row => row.streamId === streamId && row.isStreaming)
    if (row)
      Object.assign(row, { isStreaming: false, streamId: undefined, ...(parts ? { parts } : {}) })
  },
  'threads:updateThreadInfo': () => {},
}

function run(reference: any, args: any) {
  let name: string
  try {
    name = getFunctionName(reference)
  }
  catch {
    return { ok: true } // The rate limiter component.
  }
  const fn = functions[name]
  return fn ? fn(args) : { ok: true }
}

const ctx = {
  auth: { getUserIdentity: async () => null },
  runQuery: async (reference: any, args: any) => run(reference, args),
  runMutation: async (reference: any, args: any) => {
    const result = run(reference, args)
    const name = (() => {
      try {
        return getFunctionName(reference)
      }
      catch {
        return ''
      }
    })()
    if (name.startsWith('messages:'))
      writes.push(name)
    return result
  },
}

const app = new Hono()
app.onError(chatErrorHandler)
app.route('/', chatApp as unknown as Hono)

async function post(fields: Record<string, string>) {
  const body = new FormData()
  for (const [key, value] of Object.entries({ threadId: 't1', lockerKey: 'k', ...fields }))
    body.append(key, value)
  const response = await app.request('/stream', { method: 'POST', body }, ctx)
  return { status: response.status, text: await response.text() }
}

/** Requests that would have left for a provider. */
let outbound: { url: string, auth: string | null, body: any }[]

beforeEach(() => {
  rows = [
    message('u1', 'user', 'Q1'),
    message('a1', 'assistant', 'A1 precious'),
    message('u2', 'user', 'Q2'),
    message('a2', 'assistant', 'A2 precious', 'hosted', 'auto/free'),
  ]
  writes = []
  outbound = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (input: any, init: any) => {
    const headers = new Headers(init?.headers)
    outbound.push({ url: String(input?.url ?? input), auth: headers.get('authorization') ?? headers.get('x-api-key'), body: JSON.parse(init.body) })
    return Response.json({ error: { message: 'captured' } }, { status: 400 })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.doUnmock('ai')
  vi.resetModules()
})

describe('a request whose model cannot run', () => {
  it.each([
    ['regenerate without the key', { provider: 'openai', model: 'gpt-4o', regenerateMessageId: 'a1' }],
    ['edit without the key', { provider: 'openai', model: 'gpt-4o', editMessageId: 'u1', content: 'Q1 edited' }],
    ['new turn without the key', { provider: 'openai', model: 'gpt-4o', content: 'Q3' }],
    ['edit with an unknown provider', { provider: 'nope', model: 'x', apiKey: 'k', editMessageId: 'u1', content: 'Q1 edited' }],
    ['edit with an unknown hosted model', { provider: 'hosted', model: 'nope', editMessageId: 'u1', content: 'Q1 edited' }],
  ])('leaves the thread untouched: %s', async (_name, fields) => {
    const before = structuredClone(rows)

    expect((await post(fields as Record<string, string>)).status).toBe(400)

    expect(writes).toEqual([])
    expect(rows).toEqual(before)
  })
})

describe('regenerate key ownership', () => {
  it('never sends one provider\'s key to another', async () => {
    const before = structuredClone(rows)

    const { status, text } = await post({ provider: 'anthropic', model: 'claude', apiKey: 'ANTHROPIC-KEY', regenerateMessageId: 'a1' })

    expect(outbound).toEqual([])
    expect(status).toBe(400)
    expect(text).toContain('openai')
    expect(rows).toEqual(before)
  })

  it('calls the reply\'s provider with its own key, answering only the turns before it', async () => {
    expect((await post({ provider: 'openai', model: 'gpt-4o', apiKey: 'OPENAI-KEY', regenerateMessageId: 'a1' })).status).toBe(200)

    expect(outbound).toHaveLength(1)
    expect(outbound[0]).toMatchObject({ url: expect.stringContaining('api.openai.com'), auth: 'Bearer OPENAI-KEY' })
    const prompt = JSON.stringify(outbound[0]!.body)
    expect(prompt).toContain('Q1')
    expect(prompt).not.toContain('Q2')
  })

  it('does not hand a BYOK key to the hosted chain', async () => {
    expect((await post({ provider: 'openai', model: 'gpt-4o', apiKey: 'OPENAI-KEY', regenerateMessageId: 'a2' })).status).toBe(200)

    expect(outbound.length).toBeGreaterThan(0)
    expect(JSON.stringify(outbound)).not.toContain('OPENAI-KEY')
  })
})

it('edit answers the new text and none of the dropped turns', async () => {
  expect((await post({ provider: 'openai', model: 'gpt-4o', apiKey: 'OPENAI-KEY', editMessageId: 'u2', content: 'Q2 edited' })).status).toBe(200)

  const prompt = JSON.stringify(outbound[0]!.body)
  expect(prompt).toContain('A1 precious')
  expect(prompt).toContain('Q2 edited')
  expect(prompt).not.toContain('A2 precious')
  expect(rows.map(row => row._id)).toEqual(['u1', 'a1', 'u2', 'edited'])
})

describe('a start that fails after the row was opened', () => {
  it.each([
    ['regenerate', { regenerateMessageId: 'a1' }],
    ['edit', { editMessageId: 'u2', content: 'Q2 edited' }],
    ['new turn', { content: 'Q3' }],
  ])('leaves no streaming row and no cancel poll: %s', async (name, fields) => {
    vi.resetModules()
    vi.doMock('ai', async importOriginal => ({
      ...await importOriginal<typeof import('ai')>(),
      streamText: () => { throw new Error('boom') },
    }))
    const setInterval = vi.spyOn(globalThis, 'setInterval')
    const { chatApp } = await import('../../convex/http/chat')
    const failing = new Hono()
    failing.onError(chatErrorHandler)
    failing.route('/', chatApp as unknown as Hono)
    const body = new FormData()
    for (const [key, value] of Object.entries({ threadId: 't1', lockerKey: 'k', provider: 'openai', model: 'gpt-4o', apiKey: 'K', ...fields }))
      body.append(key, value as string)

    expect((await failing.request('/stream', { method: 'POST', body }, ctx)).status).toBe(500)

    expect(rows.filter(row => row.isStreaming)).toEqual([])
    expect(setInterval).not.toHaveBeenCalled()
    if (name === 'regenerate')
      expect(rows[1]!.parts).toEqual([{ type: 'text', text: 'A1 precious' }])
  })
})
