import type { Doc } from '../../../convex/_generated/dataModel'
import { readStreamProblem, readStreamUsage } from '@local/common/src/chatStream'
import { getFunctionName } from 'convex/server'
import { ConvexError } from 'convex/values'
import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as messageFunctions from '../../../convex/messages'
import * as threadFunctions from '../../../convex/threads'
import { chatApp } from '../../http/chat'
import { chatErrorHandler } from '../../http/errors'

/**
 * Drives the real HTTP handler against an in-memory `messages` table, so what is asserted is the
 * rows a rejected request leaves behind and the request a provider would receive.
 */

type Message = Doc<'messages'>

function message(id: string, role: Message['role'], text: string, provider = 'openai', model = 'gpt-4o') {
  return {
    _id: id,
    threadId: 't1',
    role,
    provider,
    model,
    parts: [
      { type: 'text', text },
    ],
    timestamp: 0,
    isStreaming: false,
  } as unknown as Message
}

let rows: Message[]
let thread: any
/** Net change to the thread's message count. */
const counted = () => thread.messageCount - 4
/** Names of mutations that changed a message. */
let writes: string[]

/** The slice of `ctx.db` the message functions use, over `rows`. */
const db = {
  /** Convex answers null for a string that is no id of the table. */
  normalizeId: (_table: string, id: string) => id.startsWith('bogus')
    ? null
    : id,
  get: async (_table: string, id: string) => structuredClone(id === 't1'
    ? thread
    : rows.find(row => row._id === id)) ?? null,
  insert: async (_table: string, row: any) => {
    const _id = `new${rows.length}`
    rows.push({ ...row, _id })
    return _id
  },
  patch: async (_table: string, id: string, patch: any) => {
    const row: any = id === 't1'
      ? thread
      : rows.find(row => row._id === id)
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined)
        delete row[key]
      else
        row[key] = value
    }
  },
  delete: async (_table: string, id: string) => {
    rows = rows.filter(row => row._id !== id)
  },
  query: () => {
    let found = rows
    const compare = (test: (a: any, b: any) => boolean) => function (this: unknown, field: string, value: unknown) {
      found = found.filter((row: any) => row[field] !== undefined && test(row[field], value))
      return this
    }
    const range = {
      eq: compare((a, b) => a === b),
      gte: compare((a, b) => a >= b),
      lte: compare((a, b) => a <= b),
    }
    const query = {
      withIndex: (_name: string, build: (q: any) => unknown) => {
        build(range)
        return query
      },
      filter: () => query,
      order: (direction: string) => {
        if (direction === 'desc')
          found = [...found].reverse()
        return query
      },
      take: async (count: number) => structuredClone(found.slice(0, count)),
      collect: async () => structuredClone(found),
      first: async () => structuredClone(found[0]) ?? null,
      async* [Symbol.asyncIterator]() {
        yield* structuredClone(found)
      },
    }
    return query
  },
}

let functionCtx: any
/** What the rate limiter does when a request asks it. */
let limit: (name: string) => unknown
let lastMutation: Promise<unknown> = Promise.resolve()

async function run(reference: any, args: any): Promise<any> {
  let name: string
  try {
    name = getFunctionName(reference)
  }
  catch {
    // The rate limiter component.
    return limit(args.name)
  }
  if (name === 'threads:getForWriting')
    return await (threadFunctions as any).getForWriting._handler(functionCtx, args)
  if (!name.startsWith('messages:'))
    return undefined
  return await (messageFunctions as any)[name.slice('messages:'.length)]._handler(functionCtx, args)
}

const ctx: any = {
  auth: {
    getUserIdentity: async () => null,
  },
  db,
  runQuery: run,
  // One at a time: Convex mutations are serialisable.
  runMutation: (reference: any, args: any) => {
    const result = lastMutation.then(async () => {
      const before = JSON.stringify(rows)
      const value = await run(reference, args)
      if (JSON.stringify(rows) !== before)
        writes.push(getFunctionName(reference))
      return value
    })
    lastMutation = result.catch(() => {})
    return result
  },
}

// Inside a mutation, component calls join its transaction.
functionCtx = { ...ctx, runMutation: run }

const app = new Hono()
app.onError(chatErrorHandler)
app.route('/', chatApp as unknown as Hono)

function jsonRequest(fields: object) {
  return {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ threadId: 't1', lockerKey: 'k', ...fields }),
  }
}

async function post(fields: object, env = {}) {
  const response = await app.request('/stream', jsonRequest(fields), {
    ...ctx,
    ...env,
  })
  return { status: response.status, text: await response.text() }
}

/** What the provider answers. */
let respond: (signal?: AbortSignal) => Response | Promise<Response>

/** An OpenAI Responses API stream saying `text`, or failing before or `after` it says anything. */
function openAiStream(text: string | { error: string }, after?: { error: string }, incomplete?: string, usage: object = { input_tokens: 1, output_tokens: 1 }): Response {
  const failure = ({ error }: { error: string }) => ({
    type: 'error',
    sequence_number: 0,
    error: {
      type: 'server_error',
      code: 'x',
      message: error,
      param: null,
    },
  })
  const events = typeof text === 'string'
    ? [
        {
          type: 'response.created',
          response: { id: 'r', created_at: 0, model: 'gpt-4o' },
        },
        {
          type: 'response.output_item.added',
          output_index: 0,
          item: { type: 'message', id: 'm', phase: null },
        },
        {
          type: 'response.output_text.delta',
          item_id: 'm',
          delta: text,
          logprobs: null,
        },
        {
          type: 'response.output_item.done',
          output_index: 0,
          item: { type: 'message', id: 'm', phase: null },
        },
        after
          ? failure(after)
          : {
              type: incomplete
                ? 'response.incomplete'
                : 'response.completed',
              response: {
                incomplete_details: incomplete
                  ? { reason: incomplete }
                  : null,
                usage,
              },
            },
      ]
    : [
        failure(text),
      ]
  return new Response(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  })
}

/** Requests that would have left for a provider. */
let outbound: { url: string, auth: string | null, body: any }[]

const texts = () => rows.map(row => row.parts.map((part: any) => part.text ?? '').join(''))

beforeEach(() => {
  rows = [
    message('u1', 'user', 'Q1'),
    message('a1', 'assistant', 'A1 precious'),
    message('u2', 'user', 'Q2'),
    message('a2', 'assistant', 'A2 precious', 'hosted', 'auto/free'),
  ]
  writes = []
  thread = { _id: 't1', lockerKey: 'k', messageCount: 4 }
  limit = () => ({ ok: true })
  respond = () => Response.json({
    error: { message: 'captured' },
  }, { status: 400 })
  outbound = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.stubGlobal('fetch', async (input: any, init: any) => {
    const headers = new Headers(init?.headers)
    outbound.push({
      url: String(input?.url ?? input),
      auth: headers.get('authorization') ?? headers.get('x-api-key'),
      body: JSON.parse(init.body),
    })
    return respond(init.signal)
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
    [
      'regenerate without the key',
      { provider: 'openai', model: 'gpt-4o', regenerateMessageId: 'a1' },
    ],
    [
      'edit without the key',
      {
        provider: 'openai',
        model: 'gpt-4o',
        editMessageId: 'u1',
        content: 'Q1 edited',
      },
    ],
    [
      'new turn without the key',
      { provider: 'openai', model: 'gpt-4o', content: 'Q3' },
    ],
    [
      'edit with an unknown provider',
      {
        provider: 'nope',
        model: 'x',
        apiKey: 'k',
        editMessageId: 'u1',
        content: 'Q1 edited',
      },
    ],
  ])('leaves the thread untouched: %s', async (_name, fields) => {
    const before = structuredClone(rows)

    expect((await post(fields)).status).toBe(400)

    expect(writes).toEqual([])
    expect(rows).toEqual(before)
  })
})

// Goes with `acceptLegacyForm`.
it('still takes the form that tabs opened before the JSON body send', async () => {
  respond = () => openAiStream('A3')
  const body = new FormData()
  for (const [key, value] of Object.entries({
    threadId: 't1',
    lockerKey: 'k',
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'OPENAI-KEY',
    content: '{"not":"parsed"}',
    modelOptions: JSON.stringify({ temperature: 0.5, traits: 'pirate' }),
    personalContext: JSON.stringify({ aboutYou: 'a sailor' }),
    context: JSON.stringify({ from: 'Ann' }),
    streamId: 's1',
  }))
    body.append(key, value)

  const response = await app.request('/stream', { method: 'POST', body }, ctx)
  expect(await response.text()).toContain('A3')

  expect(outbound[0]).toMatchObject({
    auth: 'Bearer OPENAI-KEY',
    body: { temperature: 0.5 },
  })
  expect(JSON.stringify(outbound[0]!.body)).toMatch(/pirate.*a sailor/)
  expect(rows.at(-2)).toMatchObject({
    context: { from: 'Ann' },
    parts: [
      { text: '{"not":"parsed"}' },
    ],
  })
})

describe('regenerate key ownership', () => {
  it('never sends one provider\'s key to another', async () => {
    const before = structuredClone(rows)

    const { status, text } = await post({
      provider: 'anthropic',
      model: 'claude',
      apiKey: 'ANTHROPIC-KEY',
      regenerateMessageId: 'a1',
    })

    expect(outbound).toEqual([])
    expect(status).toBe(400)
    expect(text).toContain('openai')
    expect(rows).toEqual(before)
  })

  it('calls the reply\'s provider with its own key, answering only the turns before it', async () => {
    expect((await post({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'OPENAI-KEY',
      regenerateMessageId: 'a1',
    })).status).toBe(200)

    expect(outbound).toHaveLength(1)
    expect(outbound[0]).toMatchObject({
      url: expect.stringContaining('api.openai.com'),
      auth: 'Bearer OPENAI-KEY',
    })
    const prompt = JSON.stringify(outbound[0]!.body)
    expect(prompt).toContain('Q1')
    expect(prompt).not.toContain('Q2')
  })

  it('does not hand a BYOK key to the hosted chain', async () => {
    expect((await post({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'OPENAI-KEY',
      regenerateMessageId: 'a2',
    })).status).toBe(200)

    expect(outbound.length).toBeGreaterThan(0)
    expect(JSON.stringify(outbound)).not.toContain('OPENAI-KEY')
  })
})

describe('a sealed key', () => {
  const ask = { provider: 'openai', model: 'gpt-4o', content: 'Q3' }
  const edit = { ...ask, editMessageId: 'u2' }
  const regenerate = { provider: 'openai', model: 'gpt-4o', regenerateMessageId: 'a1' }
  const ann = {
    auth: {
      getUserIdentity: async () => ({ tokenIdentifier: 'i|ann', subject: 'ann', issuer: 'i' }),
    },
  }

  async function seal(fields: object, env = {}) {
    const response = await app.request('/keys/seal', jsonRequest({
      provider: 'openai',
      apiKey: 'OPENAI-KEY',
      remember: true,
      ...fields,
    }), {
      ...ctx,
      ...env,
    })
    return { status: response.status, body: await response.json() as any }
  }

  beforeEach(() => vi.stubEnv('CHAT_KEY_SECRET', btoa('x'.repeat(32))))
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ['a new turn', ask],
    ['an edit', edit],
    ['a regenerated reply', regenerate],
  ])('reaches the provider opened, for %s', async (_, fields) => {
    const { body: { sealedKey } } = await seal({})
    respond = () => openAiStream('Hello')
    expect((await post({ ...fields, sealedKey })).status).toBe(200)

    expect(outbound.map(request => request.auth)).toEqual(['Bearer OPENAI-KEY'])
    expect(JSON.stringify([rows, outbound[0]!.body])).not.toMatch(/OPENAI-KEY|v1\.guest/)
  })

  it.each([
    ['a new turn', ask],
    ['an edit', edit],
    ['a regenerated reply', regenerate],
  ])('changes nothing when it is refused, for %s', async (_, fields) => {
    const before = structuredClone(rows)
    const { body: { sealedKey } } = await seal({}, ann)
    const { body: { sealedKey: guestKey } } = await seal({})

    expect((await post({ ...fields, sealedKey })).status).toBe(401)
    expect((await post({ ...fields, sealedKey: guestKey }, ann)).status).toBe(400)
    vi.stubEnv('CHAT_KEY_SECRET', '')
    expect(await post({ ...fields, sealedKey }, ann)).toMatchObject({
      status: 503,
      text: expect.stringContaining('right now'),
    })
    expect(outbound).toEqual([])
    expect(rows).toEqual(before)
  })

  it('is not made for an address that is not allowed, nor without the secret', async () => {
    const custom = { type: 'openai', baseURL: 'https://127.0.0.1' }
    expect((await seal({ provider: 'custom:a', custom })).status).toBe(400)
    expect((await seal({ provider: 'custom:a' })).status).toBe(400)
    expect((await seal({ apiKey: ' ' })).status).toBe(400)
    const spaced = await seal({ apiKey: 'two words' })
    expect(spaced.status).toBe(400)
    expect(JSON.stringify(spaced.body)).not.toContain('two words')

    vi.stubEnv('CHAT_KEY_SECRET', '')
    expect((await seal({})).status).toBe(503)
  })
})

it('neither providers nor people with the share link get an account id', async () => {
  const ann = {
    auth: {
      getUserIdentity: async () => ({ tokenIdentifier: 'i|ann', subject: 'user_ann', issuer: 'i' }),
    },
  }
  respond = () => openAiStream('A3')
  await post({
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'K',
    content: 'Q3',
    context: { from: 'Ann' },
  }, ann)

  // Stored, as only the server may know it.
  expect(rows.at(-2)!.context).toEqual({ from: 'Ann', uid: 'user_ann' })
  expect(JSON.stringify(outbound[0]!.body)).toContain('Ann')
  expect(JSON.stringify(outbound[0]!.body)).not.toContain('user_ann')

  const listed = await (messageFunctions as any).listByThread._handler(ctx, { threadId: 't1', lockerKey: 'k' })
  const got = await (messageFunctions as any).get._handler(ctx, { messageId: rows.at(-2)!._id, lockerKey: 'k' })
  expect(listed.at(-2).context).toEqual({ from: 'Ann' })
  expect(got.context).toEqual({ from: 'Ann' })
})

it('edit answers the new text and none of the dropped turns', async () => {
  respond = () => openAiStream('A2 new')
  expect((await post({
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'OPENAI-KEY',
    editMessageId: 'u2',
    content: 'Q2 edited',
  })).status).toBe(200)

  const prompt = JSON.stringify(outbound[0]!.body)
  expect(prompt).toContain('A1 precious')
  expect(prompt).toContain('Q2 edited')
  expect(prompt).not.toContain('A2 precious')
  expect(texts()).toEqual([
    'Q1',
    'A1 precious',
    'Q2 edited',
    'A2 new',
  ])
  expect(rows.some(row => row.isStreaming)).toBe(false)
  expect(counted()).toBe(0)
})

const regenerate = {
  provider: 'openai',
  model: 'gpt-4o',
  apiKey: 'K',
  regenerateMessageId: 'a1',
}
const edit = {
  provider: 'openai',
  model: 'gpt-4o',
  apiKey: 'K',
  editMessageId: 'u1',
  content: 'Q1 edited',
}

const turn = {
  provider: 'openai',
  model: 'gpt-4o',
  apiKey: 'K',
  content: 'Q3',
}

/** What the stream says in the end about how the reply went. */
const problemOf = (text: string) => readStreamProblem(JSON.parse(text.split('\n').findLast(line => line.startsWith('data: {'))!.slice('data: '.length)))

describe('a provider that fails before any output', () => {
  const failures: [string, () => Response][] = [
    [
      'rejects the key',
      () => Response.json({
        error: { message: 'Incorrect API key' },
      }, { status: 401 }),
    ],
    [
      'errors in the stream',
      () => openAiStream({ error: 'Incorrect API key' }),
    ],
  ]

  it.each(failures.flatMap(([name, fail]) => [
    [`regenerate, ${name}`, regenerate, fail] as const,
    [`edit, ${name}`, edit, fail] as const,
  ]))('changes nothing in the thread but tells the user: %s', async (_name, fields, fail) => {
    respond = fail
    const before = texts()

    const { status, text } = await post(fields)

    expect(status).toBe(200)
    expect(text).toContain('Incorrect API key')
    expect(texts()).toEqual(before)
    expect(rows.some(row => row.isStreaming)).toBe(false)
    expect(counted()).toBe(0)
  })

  it.each(failures)('is recorded for a new turn, which replaces nothing, but not as the model\'s words: %s', async (_name, fail) => {
    respond = fail
    const { text } = await post(turn)

    const error = {
      code: fail === failures[0]![1]
        ? 'apiKey'
        : 'unavailable',
      detail: expect.stringContaining('Incorrect API key'),
    }
    expect(rows.at(-1)).toMatchObject({ error, isStreaming: false })
    expect(texts().at(-1)).toBe('')
    expect(problemOf(text)).toEqual({ error })
    // For tabs that do not know the field yet.
    expect(text).toContain('"type":"error"')
  })

  it('never tells a model of it later', async () => {
    respond = failures[0]![1]
    await post(turn)
    respond = () => openAiStream('A4')
    await post({ ...turn, content: 'Q4' })

    const { input } = outbound.at(-1)!.body
    expect(JSON.stringify(input)).toMatch(/Q3.*\[no reply\].*Q4/)
    expect(JSON.stringify(input)).not.toContain('Incorrect')
    // Some servers refuse a question that follows another one.
    expect(input.slice(1).map(({ role }: any) => role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
    ])
  })

  it('replaces the content once something was said before it', async () => {
    rows[1]!.cutOff = true
    respond = () => openAiStream('half', { error: 'Overloaded' })
    const { text } = await post(regenerate)

    expect(texts()[1]).toBe('half')
    expect(rows[1]).toMatchObject({
      error: { code: 'unavailable', detail: 'Overloaded' },
    })
    expect(rows[1]!.cutOff).toBeUndefined()
    expect(problemOf(text)).toEqual({
      error: { code: 'unavailable', detail: 'Overloaded' },
    })

    respond = () => openAiStream('whole')
    await post(regenerate)
    expect(texts()[1]).toBe('whole')
    expect(rows[1]!.error).toBeUndefined()
  })

  it('stores no key that the provider quotes', async () => {
    respond = () => Response.json({
      error: { message: 'Wrong: sk-0123456789' },
    }, { status: 401 })
    const { text } = await post({ ...turn, apiKey: 'sk-0123456789' })

    expect(rows.at(-1)!.error!.detail).toBe('Wrong: [key removed]')
    expect(JSON.stringify(rows) + text).not.toContain('sk-0123456789')
  })
})

describe('a reply that reached its token limit', () => {
  const cut = () => openAiStream('half', undefined, 'max_output_tokens')

  it('says so, until it is generated again', async () => {
    respond = cut
    const { text } = await post(regenerate)
    expect(rows[1]).toMatchObject({ cutOff: true, isStreaming: false })
    expect(problemOf(text)).toEqual({ cutOff: true })

    respond = () => openAiStream('whole')
    expect(problemOf((await post(regenerate)).text)).toEqual({})
    expect(texts()[1]).toBe('whole')
    expect(rows[1]!.cutOff).toBeUndefined()
  })
})

it('a reply keeps the tokens its provider counted, until it is generated again', async () => {
  const usageOf = (text: string) => text.split('\n')
    .filter(line => line.startsWith('data: {'))
    .map(line => readStreamUsage(JSON.parse(line.slice('data: '.length))))
    .find(Boolean)
  respond = () => openAiStream('counted', undefined, undefined, {
    input_tokens: 1200,
    input_tokens_details: { cached_tokens: 1000 },
    output_tokens: 34,
    output_tokens_details: { reasoning_tokens: 20 },
  })
  const { text } = await post(regenerate)
  const usage = {
    input: 1200,
    cached: 1000,
    output: 34,
    thinking: 20,
  }
  expect(rows[1]!.usage).toEqual(usage)
  expect(usageOf(text)).toEqual(usage)

  // Some servers count nothing.
  respond = () => openAiStream('again', undefined, undefined, { input_tokens: 0, output_tokens: 0 })
  expect(usageOf((await post(regenerate)).text)).toBeUndefined()
  expect(texts()[1]).toBe('again')
  expect(rows[1]!.usage).toBeUndefined()
})

it('a reply of a hosted model that is gone can be generated again, by another one', async () => {
  rows[3]!.model = 'gone/model'
  respond = () => openAiStream('whole')
  await post({ provider: 'hosted', model: 'gone/model', regenerateMessageId: 'a2' })

  expect(outbound.length).toBeGreaterThan(0)
  expect(rows[3]!.model).toBe('auto/free')
})

it('a failed tool call is no failure of the reply', async () => {
  respond = () => {
    respond = () => openAiStream('Sorry')
    return new Response([
      {
        type: 'response.created',
        response: { id: 'r', created_at: 0, model: 'gpt-4o' },
      },
      {
        type: 'response.output_item.done',
        output_index: 0,
        item: {
          type: 'function_call',
          id: 'f',
          call_id: 'c',
          name: 'nope',
          arguments: '{}',
          status: 'completed',
        },
      },
      {
        type: 'response.completed',
        response: {
          usage: { input_tokens: 1, output_tokens: 1 },
        },
      },
    ].map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  const { text } = await post({
    ...turn,
    modelOptions: { tools: true },
  })

  expect(texts().at(-1)).toBe('Sorry')
  expect(rows.at(-1)!.parts).toContainEqual(expect.objectContaining({ toolName: 'nope', state: 'output-error' }))
  expect(rows.at(-1)!.error).toBeUndefined()
  expect(problemOf(text)).toEqual({})
})

it('a reply with a step that was not counted has no number, as it would be too low', async () => {
  const step = (usage: object, item?: object) => new Response([
    {
      type: 'response.created',
      response: { id: 'r', created_at: 0, model: 'gpt-4o' },
    },
    ...item
      ? [
          { type: 'response.output_item.done', output_index: 0, item },
        ]
      : [],
    {
      type: 'response.completed',
      response: { usage },
    },
  ].map(event => `data: ${JSON.stringify(event)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  })
  const call = {
    type: 'function_call',
    id: 'f',
    call_id: 'c',
    name: 'nope',
    arguments: '{}',
    status: 'completed',
  }
  const counted = { input_tokens: 500, output_tokens: 20 }

  for (const [last, usage] of [
    [
      counted,
      { input: 1000, output: 40 },
    ],
    [
      { input_tokens: 0, output_tokens: 0 },
      undefined,
    ],
  ] as const) {
    outbound = []
    respond = () => outbound.length === 1
      ? step(counted, call)
      : step(last)
    await post({
      ...regenerate,
      modelOptions: { tools: true },
    })
    expect(outbound).toHaveLength(2)
    expect(rows[1]!.usage).toEqual(usage)
  }
})

it('a reply whose action died says so beside its text', async () => {
  rows[1] = {
    ...rows[1]!,
    isStreaming: true,
    streamId: 's1',
  }
  await (messageFunctions as any).resolveStuckStreamMessages._handler(ctx, {})

  expect(rows[1]).toMatchObject({
    error: { code: 'timedOut' },
    isStreaming: false,
  })
  expect(texts()[1]).toBe('A1 precious')
})

describe('while the provider has not answered yet', () => {
  let answer: (response: Response) => void
  beforeEach(() => {
    respond = () => new Promise<Response>((resolve) => { answer = resolve })
  })
  const listed = async () => (await (messageFunctions as any).listByThread._handler(ctx, { threadId: 't1', lockerKey: 'k' })).map((row: Message) => (row.parts[0] as any)?.text)
  const latest = async () => await (messageFunctions as any).latestIdByThread._handler(ctx, { threadId: 't1', lockerKey: 'k' })
  const original = [
    'Q1',
    'A1 precious',
    'Q2',
    'A2 precious',
  ]

  it.each([
    ['regenerate', regenerate],
    ['edit', edit],
  ] as const)('%s keeps showing the old thread, then swaps it in one step', async (name, fields) => {
    const done = post(fields)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    expect(await listed()).toEqual(original)
    expect(await latest()).toBe('a2')

    answer(openAiStream('A1 new'))
    await done

    expect(texts()).toEqual(name === 'edit'
      ? ['Q1 edited', 'A1 new']
      : ['Q1', 'A1 new', 'Q2', 'A2 precious'])
    expect(counted()).toBe(name === 'edit'
      ? -2
      : 0)
  })

  it.each([
    ['regenerate', regenerate],
    ['edit', edit],
  ] as const)('%s leaves the old thread when the action dies', async (_name, fields) => {
    const done = post(fields)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))

    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 11 * 60_000)
    await (messageFunctions as any).resolveStuckStreamMessages._handler(ctx, {})
    clock.mockRestore()

    expect(texts()).toEqual(original)
    expect(rows.some(row => row.isStreaming)).toBe(false)
    answer(openAiStream('late'))
    await done
    expect(texts()).toEqual(original)
  })

  it.each([
    ['regenerate', regenerate],
    ['edit', edit],
  ] as const)('%s leaves the old thread when stopped', async (_name, fields) => {
    const done = post(fields)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    await (messageFunctions as any).requestStop._handler(ctx, { messageId: rows.find(row => row.isStreaming)!._id, lockerKey: 'k' })
    answer(openAiStream('late'))
    await done

    expect(texts()).toEqual(original)
    expect(counted()).toBe(0)
  })

  it('committing an edit changes the latest id even when the count stays the same', async () => {
    const done = post({ ...edit, editMessageId: 'u2', content: 'Q2 edited' })
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    expect(await latest()).toBe('a2')

    answer(openAiStream('A2 new'))
    await done

    expect(counted()).toBe(0)
    expect(await latest()).toBe(rows.at(-1)!._id)
    expect(await latest()).not.toBe('a2')
  })

  it('a stopped regenerate cannot write into the next one', async () => {
    const first = post(regenerate)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    const answerFirst = answer
    await (messageFunctions as any).requestStop._handler(ctx, { messageId: 'a1', lockerKey: 'k' })

    const second = post(regenerate)
    await vi.waitFor(() => expect(outbound).toHaveLength(2))
    const { streamId } = rows[1]!
    // The first action's poll must still see that it was stopped, though the row streams again.
    expect(await (messageFunctions as any).isCancelRequested._handler(ctx, { messageId: 'a1', streamId: 'stream-first' })).toBe(true)
    expect(await (messageFunctions as any).isCancelRequested._handler(ctx, { messageId: 'a1', streamId })).toBe(false)

    answerFirst(openAiStream('late'))
    await first
    expect(texts()).toEqual(original)

    answer(Response.json({
      error: { message: 'down' },
    }, { status: 401 }))
    await second
    expect(texts()).toEqual(original)
  })

  it('a stopped stream cannot overwrite what its stopped successor saved', async () => {
    const save = async (streamId: string, text: string) => await (messageFunctions as any).updateStreamingMessage._handler(ctx, {
      messageId: 'a1',
      streamId,
      parts: [
        { type: 'text', text },
      ],
    })
    const stop = async () => await (messageFunctions as any).requestStop._handler(ctx, { messageId: 'a1', lockerKey: 'k' })
    rows = [
      {
        ...message('a1', 'assistant', 'old'),
        isStreaming: true,
        streamId: 's1',
      } as Message,
    ]
    await stop()
    await (messageFunctions as any).restartStreamingMessage._handler(ctx, { messageId: 'a1', streamId: 's2' })
    await save('s2', 'newer')
    await stop()

    expect(await save('s1', 'late')).toBe(false)
    expect(texts()).toEqual(['newer'])
    // The stream that was stopped last may still finish its text.
    expect(await save('s2', 'newer text')).toBe(true)
    expect(texts()).toEqual(['newer text'])
  })

  it('a stopped reply still keeps the text produced before the stop', async () => {
    rows = [
      {
        ...message('a1', 'assistant', 'par'),
        isStreaming: true,
        streamId: 's1',
      } as Message,
    ]
    await (messageFunctions as any).requestStop._handler(ctx, { messageId: 'a1', lockerKey: 'k' })
    await (messageFunctions as any).updateStreamingMessage._handler(ctx, {
      messageId: 'a1',
      streamId: 's1',
      parts: [
        { type: 'text', text: 'partial' },
      ],
    })

    expect(texts()).toEqual(['partial'])
  })

  it.each([
    ['regenerate', regenerate],
    ['edit', edit],
  ] as const)('after a crash, %s says when to retry', async (_name, fields) => {
    void post(fields)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))

    const { status, text } = await post(fields)
    expect(status).toBe(400)
    expect(text).toMatch(/still closing.*minutes/)
    answer(openAiStream('x'))
  })

  it('an edit does not delete a message sent meanwhile', async () => {
    const done = post(edit)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    rows.push(message('u3', 'user', 'sent meanwhile'))
    answer(openAiStream('A1 new'))
    await done

    expect(texts()).toEqual(['Q1 edited', 'A1 new', 'sent meanwhile'])
  })
})

describe('a new turn beside an edit', () => {
  it('is refused without a trace while the edit awaits its first output', async () => {
    let answer!: (response: Response) => void
    respond = () => new Promise<Response>((resolve) => { answer = resolve })
    const editing = post(edit)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    const before = structuredClone(rows)

    const { status, text } = await post(turn)

    expect(status).toBe(400)
    expect(text).toMatch(/still streaming/)
    expect(rows).toEqual(before)
    expect(counted()).toBe(0)
    expect(outbound).toHaveLength(1)

    answer(openAiStream('A1 new'))
    await editing
    expect(texts()).toEqual(['Q1 edited', 'A1 new'])
  })

  it.each([
    ['turn first', turn, edit],
    ['edit first', edit, turn],
  ])('never becomes half a turn when both start at once: %s', async (_name, first, second) => {
    respond = () => openAiStream('new')
    const results = await Promise.all([
      post(first),
      post(second),
    ])

    expect(results.map(result => result.status).sort()).toEqual([200, 400])
    const turnWon = results[first === turn
      ? 0
      : 1]!.status === 200
    expect(texts()).toEqual(turnWon
      ? [
          'Q1',
          'A1 precious',
          'Q2',
          'A2 precious',
          'Q3',
          'new',
        ]
      : ['Q1 edited', 'new'])
    expect(counted()).toBe(turnWon
      ? 2
      : -2)
  })
})

describe('the end of a reply', () => {
  /** An OpenAI stream sent piece by piece. */
  function pacedStream(chunks: string[], ms: number) {
    return new Response(new ReadableStream({
      async start(controller) {
        const events = (await openAiStream('X').text()).split('\n\n').filter(Boolean)
        const send = (event: string) => controller.enqueue(new TextEncoder().encode(`${event}\n\n`))
        events.slice(0, 2).forEach(send)
        for (const chunk of chunks) {
          send(events[2]!.replace('"delta":"X"', `"delta":"${chunk}"`))
          await new Promise(resolve => setTimeout(resolve, ms))
        }
        events.slice(3).forEach(send)
        controller.close()
      },
    }), {
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  const runMutation = ctx.runMutation
  afterEach(() => {
    ctx.runMutation = runMutation
  })
  /** Makes periodic saves take effect only after `ms`. */
  function slowSaves(ms: number) {
    ctx.runMutation = async (reference: any, args: any) => {
      if (args.messageId && args.parts)
        await new Promise(resolve => setTimeout(resolve, ms))
      return await runMutation(reference, args)
    }
  }

  it('is stored when a slow save is still in flight', async () => {
    slowSaves(700)
    respond = () => pacedStream(['start', ' end'], 600)
    await post(turn)
    expect(texts().at(-1)).toBe('start end')

    // The save that was in flight must not put the older text back.
    await new Promise(resolve => setTimeout(resolve, 1500))
    expect(texts().at(-1)).toBe('start end')
    expect(rows.some(row => row.isStreaming)).toBe(false)
  })

  it('is stored when the save outlives the stream by far', async () => {
    slowSaves(2500)
    respond = () => pacedStream(['start', ' end'], 100)
    await post(turn)
    await new Promise(resolve => setTimeout(resolve, 2600))
    expect(texts().at(-1)).toBe('start end')
  }, 15_000)

  it('is empty when the model said nothing', async () => {
    respond = () => pacedStream([], 0)
    await post(turn)
    expect(texts().at(-1)).toBe('')
    expect(rows.at(-1)!.parts.filter((part: any) => part.type !== 'step-start')).toEqual([])
    expect(rows.at(-1)!.isStreaming).toBe(false)
  })

  it.each([
    ['fast saves', 0],
    ['a slow save in flight', 700],
  ])('keeps what was streamed up to a stop: %s', async (_name, ms) => {
    // Convex kills the action on the abort's uncaught error, so nothing runs after it.
    let isDead = false
    ctx.runMutation = async (reference: any, args: any) => {
      if (args.messageId && args.parts && args.isStreaming === undefined)
        await new Promise(resolve => setTimeout(resolve, ms))
      return isDead
        ? undefined
        : await runMutation(reference, args)
    }
    respond = signal => new Response(new ReadableStream({
      async start(controller) {
        signal?.addEventListener('abort', () => {
          isDead = true
          controller.error(signal.reason)
        })
        const events = (await openAiStream('X').text()).split('\n\n').filter(Boolean)
        const send = (event: string) => controller.enqueue(new TextEncoder().encode(`${event}\n\n`))
        events.slice(0, 3).forEach(send)
        await new Promise(resolve => setTimeout(resolve, 50))
        send(events[2]!.replace('"delta":"X"', '"delta":"Y"'))
      },
    }), {
      headers: { 'content-type': 'text/event-stream' },
    })
    const done = post(turn)
    await vi.waitFor(() => expect(rows.at(-1)!.isStreaming).toBe(true))
    await new Promise(resolve => setTimeout(resolve, 150))
    await (messageFunctions as any).requestStop._handler(ctx, { messageId: rows.at(-1)!._id, lockerKey: 'k' })
    await done
    await new Promise(resolve => setTimeout(resolve, ms))
    expect(texts().at(-1)).toBe('XY')
  })

  it('stops the provider even when the last save hangs', async () => {
    let isAborted = false
    ctx.runMutation = async (reference: any, args: any) =>
      await (args.isStreaming === false
        ? new Promise(() => {})
        : runMutation(reference, args))
    respond = signal => new Response(new ReadableStream({
      start: (controller) => {
        signal?.addEventListener('abort', () => {
          isAborted = true
          controller.error(signal.reason)
        })
      },
    }), {
      headers: { 'content-type': 'text/event-stream' },
    })
    void post(turn)
    await vi.waitFor(() => expect(rows.at(-1)!.isStreaming).toBe(true))
    await (messageFunctions as any).requestStop._handler(ctx, { messageId: rows.at(-1)!._id, lockerKey: 'k' })

    await vi.waitFor(() => expect(isAborted).toBe(true), { timeout: 7000 })
  }, 10_000)

  it('keeps the end of a reply that finished by itself right after a stop', async () => {
    slowSaves(700)
    respond = () => pacedStream(['start', ' end'], 100)
    const done = post(turn)
    await vi.waitFor(() => expect(rows.at(-1)!.isStreaming).toBe(true))
    await new Promise(resolve => setTimeout(resolve, 120))
    await (messageFunctions as any).requestStop._handler(ctx, { messageId: rows.at(-1)!._id, lockerKey: 'k' })
    await done
    expect(texts().at(-1)).toBe('start end')
  })
})

describe('what a replacement stream reports at its end', () => {
  /** The last `discarded` the stream carried. */
  const verdict = (text: string) => text.split('\n')
    .filter(line => line.startsWith('data: {'))
    .map(line => JSON.parse(line.slice('data: '.length)).messageMetadata?.discarded)
    .findLast(value => value !== undefined)
  const stop = async () => await (messageFunctions as any).requestStop._handler(ctx, { messageId: rows.find(row => row.isStreaming)!._id, lockerKey: 'k' })

  it.each([
    ['regenerate', regenerate],
    ['edit', edit],
  ] as const)('%s replaced the content', async (_name, fields) => {
    respond = () => openAiStream('A1 new')
    expect(verdict((await post(fields)).text)).toBe(false)
  })

  it.each([
    ['regenerate', regenerate],
    ['edit', edit],
  ] as const)('%s was stopped before anything was saved, though output followed', async (_name, fields) => {
    let answer!: (response: Response) => void
    respond = () => new Promise<Response>((resolve) => { answer = resolve })
    const done = post(fields)
    await vi.waitFor(() => expect(outbound).toHaveLength(1))
    await stop()
    answer(openAiStream('late'))

    expect(verdict((await done).text)).toBe(true)
    expect(texts()).toEqual([
      'Q1',
      'A1 precious',
      'Q2',
      'A2 precious',
    ])
  })

  it('an aborted stream, which carries no `finish`, still says the reply was replaced', async () => {
    // Says something, then hangs until the action aborts it.
    respond = signal => new Response(new ReadableStream({
      async start(controller) {
        signal?.addEventListener('abort', () => controller.error(signal.reason))
        const events = (await openAiStream('partial').text()).split('\n\n').slice(0, 3)
        controller.enqueue(new TextEncoder().encode(`${events.join('\n\n')}\n\n`))
      },
    }), {
      headers: { 'content-type': 'text/event-stream' },
    })
    const done = post(regenerate)
    await vi.waitFor(() => expect(texts()[1]).toBe('partial'))
    await stop()

    const { text } = await done
    expect(text).toContain('"type":"abort"')
    expect(text).not.toContain('"type":"finish"')
    expect(verdict(text)).toBe(false)
    expect(texts()[1]).toBe('partial')
  })
})

describe('two requests at once', () => {
  it.each([
    ['regenerate twice', regenerate, regenerate],
    ['edit twice', edit, edit],
    ['edit and regenerate', edit, regenerate],
  ])('lets one through to the provider: %s', async (_name, first, second) => {
    respond = () => openAiStream('new')
    const statuses = (await Promise.all([
      post(first),
      post(second),
    ])).map(result => result.status)

    expect(statuses.sort()).toEqual([200, 400])
    expect(outbound).toHaveLength(1)
  })
})

describe('a start that fails after the row was opened', () => {
  it.each([
    [
      'regenerate',
      { regenerateMessageId: 'a1' },
    ],
    [
      'edit',
      { editMessageId: 'u2', content: 'Q2 edited' },
    ],
    [
      'new turn',
      { content: 'Q3' },
    ],
  ])('leaves no streaming row and no cancel poll: %s', async (name, fields) => {
    vi.resetModules()
    vi.doMock('ai', async importOriginal => ({
      ...await importOriginal<typeof import('ai')>(),
      streamText: () => { throw new Error('boom') },
    }))
    const setInterval = vi.spyOn(globalThis, 'setInterval')
    const { chatApp } = await import('../../http/chat')
    const failing = new Hono()
    failing.onError(chatErrorHandler)
    failing.route('/', chatApp as unknown as Hono)
    const request = jsonRequest({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'K',
      ...fields,
    })

    expect((await failing.request('/stream', request, ctx)).status).toBe(500)

    expect(rows.filter(row => row.isStreaming)).toEqual([])
    expect(setInterval).not.toHaveBeenCalled()
    if (name === 'new turn') {
      expect(rows.at(-1)).toMatchObject({
        parts: [],
        error: { code: 'notStarted' },
      })
    }
    if (name === 'regenerate') {
      expect(rows[1]!.parts).toEqual([
        { type: 'text', text: 'A1 precious' },
      ])
    }
  })
})

describe('a custom provider', () => {
  const custom = { type: 'openai', baseURL: 'https://api.x.com' }

  it('is called at its own address with its own key, for a new turn and an edit', async () => {
    const agent = {
      provider: 'custom:x',
      model: 'm',
      apiKey: 'X-KEY',
      custom,
    }
    await post({ ...agent, content: 'Q3' })
    await post({ ...agent, content: 'Q1 edited', editMessageId: 'u1' })

    expect(outbound.map(({ url, auth }) => ({ url, auth }))).toEqual(Array.from({ length: 2 }, () => ({
      url: 'https://api.x.com/v1/chat/completions',
      auth: 'Bearer X-KEY',
    })))
  })

  it('has Anthropic\'s cache markers when it is of that type', async () => {
    for (const type of ['openai', 'anthropic']) {
      await post({
        provider: 'custom:x',
        model: 'm',
        custom: { ...custom, type },
        content: 'Q3',
      })
    }

    expect(outbound.map(({ body }) => JSON.stringify(body).includes('cache_control'))).toEqual([false, true])
  })

  it('leaves the thread untouched when its address is refused', async () => {
    const { status } = await post({
      provider: 'custom:x',
      model: 'm',
      custom: { ...custom, baseURL: 'http://127.0.0.1' },
      content: 'Q3',
    })

    expect(status).toBe(400)
    expect(writes).toEqual([])
    expect(outbound).toEqual([])
  })

  it('cannot regenerate the reply of another one', async () => {
    rows[1]!.provider = 'custom:other'
    const regenerateWith = (provider: string) => post({
      provider,
      model: 'm',
      custom,
      apiKey: 'X-KEY',
      regenerateMessageId: 'a1',
    })

    expect((await regenerateWith('custom:x')).status).toBe(400)
    expect(outbound).toEqual([])

    await regenerateWith('custom:other')
    expect(outbound).toHaveLength(1)
  })
})

// Thousands of parts take seconds while Turbo keeps every core busy.
describe('an endpoint that ignores the output limit it was given', { timeout: 30_000 }, () => {
  const agent = {
    provider: 'custom:x',
    model: 'm',
    custom: { type: 'openai', baseURL: 'https://api.x.com' },
    modelOptions: { maxOutputTokens: 1, tools: true },
  }
  let isAborted: boolean
  const text = (content: string) => ({ content })
  const toolCall = (index: number, args: string) => ({
    tool_calls: [
      {
        index,
        id: `t${index}`,
        type: 'function',
        function: { name: 'calculate', arguments: args },
      },
    ],
  })

  /** Sends `deltas` and then `tail` again and again, for as long as it is read. */
  function endless(deltas: object[], tail: object, ms = 0) {
    isAborted = false
    const encode = (delta: object) => new TextEncoder().encode(`data: ${JSON.stringify({
      choices: [
        { index: 0, delta },
      ],
    })}\n\n`)
    return new Response(new ReadableStream({
      start: controller => deltas.forEach(delta => controller.enqueue(encode(delta))),
      async pull(controller) {
        await new Promise(resolve => setTimeout(resolve, ms))
        controller.enqueue(encode(tail))
      },
      cancel: () => { isAborted = true },
    }), {
      headers: { 'content-type': 'text/event-stream' },
    })
  }
  const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

  it.each([
    [
      'text',
      () => endless([
        text('Hi.'),
      ], text('字'.repeat(1000))),
    ],
    [
      'reasoning',
      () => endless([
        text('Hi.'),
      ], {
        reasoning_content: '字'.repeat(1000),
      }),
    ],
    [
      'one huge piece',
      () => endless([
        text('Hi.'),
      ], text('x'.repeat(1_200_000))),
    ],
    [
      'a tool call that never ends',
      () => endless([
        text('Hi.'),
        toolCall(0, '{"expression":"'),
      ], toolCall(0, '1'.repeat(1000))),
    ],
  ])('is cut off, and the reply still closed: %s', async (_name, answer) => {
    respond = answer
    const { status } = await post({ ...agent, content: 'Q3' })

    expect(status).toBe(200)
    expect(isAborted).toBe(true)
    expect(texts().at(-1)).toMatch(/^Hi\./)
    expect(rows.at(-1)!.cutOff).toBe(true)
    expect(rows.at(-1)!.isStreaming).toBe(false)
    expect(bytes(rows.at(-1))).toBeLessThan(700_000)
  })

  it.each([
    [
      'one huge',
      [
        toolCall(0, JSON.stringify({
          expression: '1'.repeat(90_000),
        })),
      ],
      true,
    ],
    [
      'very many',
      Array.from({ length: 5000 }, (_, index) => toolCall(index, '{}')),
      true,
    ],
  ])('cannot fill the reply with tool calls either: %s', async (_name, calls, outcome) => {
    respond = () => new Response([
      ...calls.map(delta => ({ delta })),
      { delta: {}, finish_reason: 'tool_calls' },
    ]
      .map(choice => `data: ${JSON.stringify({
        choices: [
          { index: 0, ...choice },
        ],
      })}\n\n`)
      .join(''), {
      headers: { 'content-type': 'text/event-stream' },
    })
    await post({ ...agent, content: 'Q3' })

    expect(outbound).toHaveLength(1)
    expect(rows.at(-1)!.error?.detail ?? rows.at(-1)!.cutOff).toBe(outcome)
    expect(rows.at(-1)!.isStreaming).toBe(false)
    expect(bytes(rows.at(-1))).toBeLessThan(700_000)
  })

  it('cannot make an error message of any length', async () => {
    respond = () => Response.json({
      error: {
        message: 'x'.repeat(1_200_000),
      },
    }, { status: 402 })
    await post({ ...agent, content: 'Q3' })

    expect(rows.at(-1)!.error!.detail).toHaveLength(1000)
    expect(rows.at(-1)!.isStreaming).toBe(false)
  })

  it('leaves the reply it should have replaced alone when nothing of it was usable', async () => {
    rows[1]!.provider = 'custom:x'
    respond = () => endless([], text('x'.repeat(1_200_000)))
    const { text: streamed } = await post({ ...agent, regenerateMessageId: 'a1' })

    expect(streamed).toContain('longer than 100000 characters')
    expect(texts()[1]).toBe('A1 precious')
    expect(rows[1]!.isStreaming).toBe(false)
  })

  it.each([
    [
      'drips',
      () => endless([
        text('Hi.'),
      ], text('.'), 1000),
      { cutOff: true },
    ],
    [
      'never answers',
      () => new Promise<Response>(() => {}),
      {
        error: { code: 'timedOut', detail: 'The reply took longer than 5 minutes' },
      },
    ],
  ])('is given up after 5 minutes: %s', async (_name, answer, outcome) => {
    vi.useFakeTimers()
    try {
      respond = answer
      const done = post({ ...agent, content: 'Q3' })
      await vi.advanceTimersByTimeAsync(4 * 60_000)
      expect(rows.at(-1)!.isStreaming).toBe(true)

      await vi.advanceTimersByTimeAsync(2 * 60_000)
      await done
      expect(rows.at(-1)).toMatchObject({ ...outcome, isStreaming: false })
    }
    finally {
      vi.useRealTimers()
    }
  })
})

describe('files sent with earlier messages', () => {
  const MiB = 1024 * 1024
  const file = (storageId: string, size = 1, type = 'image/png') => ({
    storageId,
    name: `${storageId}.${type.split('/')[1]}`,
    type,
    size,
  }) as any
  /** Its bytes are its id, so the prompt shows which file it has. */
  const storage = {
    get: vi.fn(async (id: string) => id.startsWith('gone')
      ? null
      : new Blob([id], { type: 'image/png' })),
  }
  const agent = {
    provider: 'openai',
    model: 'gpt-4o',
    apiKey: 'K',
    attachmentAccept: ['image/*'],
  }
  const ask = { ...agent, content: 'Q3' }
  const prompt = () => JSON.stringify(outbound.at(-1)!.body)
  const sent = (id: string) => prompt().includes(btoa(id))
  const note = (id: string) => prompt().includes(`[attached file: ${id}.png, image/png, not included]`)

  beforeEach(() => {
    storage.get.mockClear()
    respond = () => openAiStream('new')
  })

  it.each([
    ['a new turn', ask],
    [
      'regenerate',
      { ...agent, regenerateMessageId: 'a1' },
    ],
    [
      'an edit',
      { ...agent, content: 'Q1 edited', editMessageId: 'u1' },
    ],
  ])('are in the prompt again: %s', async (_name, fields) => {
    rows[0]!.attachments = [
      file('cat'),
    ]
    expect((await post(fields, { storage })).status).toBe(200)

    expect(sent('cat')).toBe(true)
    expect(prompt()).not.toContain('not included')
  })

  it('are named instead when the model does not take them or they are gone', async () => {
    rows[0]!.attachments = [
      file('cat'),
      file('gone'),
      {
        ...file('odd', 1, 'application/pdf'),
        name: 'a"\nb].pdf',
      },
    ]
    await post(ask, { storage })
    expect(sent('cat')).toBe(true)
    expect(note('gone')).toBe(true)
    expect(prompt()).toContain('[attached file: a b).pdf, application/pdf, not included]')
    expect(storage.get.mock.calls.flat()).not.toContain('odd')

    storage.get.mockClear()
    await post({ provider: 'hosted', model: 'auto/free', content: 'Q4' }, { storage })
    expect(note('cat')).toBe(true)
    expect(storage.get).not.toHaveBeenCalled()
  })

  it('are taken newest first up to the limit of one message, and one left out stays out', async () => {
    rows[0]!.attachments = [
      file('small', 1 * MiB),
      file('big', 6 * MiB),
    ]
    rows[2]!.attachments = [
      file('newest', 5 * MiB),
    ]
    await post(ask, { storage })
    // "small" would still fit, but could then go again when a later file changes what does.
    expect(['small', 'big', 'newest'].filter(sent)).toEqual(['newest'])
    expect(['small', 'big', 'newest'].filter(note)).toEqual(['small', 'big'])

    const first = outbound.at(-1)!.body.input.slice(0, 5)
    await post({ ...agent, content: 'Q4' }, { storage })
    expect(outbound.at(-1)!.body.input.slice(0, 5)).toEqual(first)
  })

  it('are not sent again after the provider refused them, except to try that question again', async () => {
    const turnWithFile = {
      ...ask,
      attachments: [
        file('cat'),
      ],
    }
    for (const [status, isSentAgain] of [
      [400, false],
      [429, true],
    ] as const) {
      respond = () => Response.json({
        error: { message: 'no' },
      }, { status })
      await post(turnWithFile, { storage })
      const failed = rows.at(-1)!._id
      respond = () => openAiStream('new')

      await post({ ...agent, content: 'Q4' }, { storage })
      expect(sent('cat')).toBe(isSentAgain)
      await post({ ...agent, regenerateMessageId: failed }, { storage })
      expect(sent('cat')).toBe(true)
      rows = rows.slice(0, 4)
    }
  })

  it('of answered questions are not sent again either after a prompt with them was refused', async () => {
    rows[0]!.attachments = [
      file('cat'),
    ]
    respond = () => sent('cat')
      ? Response.json({
          error: { message: 'no images' },
        }, { status: 400 })
      : openAiStream('new')

    await post(ask, { storage })
    const refused = rows.at(-1)!
    expect(refused.error?.code).toBe('refused')

    await post({ ...agent, content: 'Q4' }, { storage })
    expect(rows.at(-1)!.error).toBeUndefined()
    expect(note('cat')).toBe(true)

    await post({ ...agent, regenerateMessageId: refused._id }, { storage })
    expect(sent('cat')).toBe(true)
  })

  it('count for each message that has them', async () => {
    rows[0]!.attachments = [
      file('cat', 9 * MiB),
    ]
    rows[2]!.attachments = [
      file('cat', 9 * MiB),
    ]
    await post(ask, { storage })

    expect(prompt().split(btoa('cat'))).toHaveLength(2)
    expect(note('cat')).toBe(true)
  })

  it('look the same in the turn they are sent with, which reads them once', async () => {
    await post({
      ...ask,
      attachments: [
        file('cat'),
      ],
    }, { storage })
    const question = (body: any) => body.input.find((message: any) => JSON.stringify(message).includes('Q3'))
    expect(sent('cat')).toBe(true)
    expect(storage.get).toHaveBeenCalledTimes(1)

    const first = question(outbound.at(-1)!.body)
    await post({ ...agent, content: 'Q4' }, { storage })
    expect(question(outbound.at(-1)!.body)).toEqual(first)
  })
})

describe('a request the caller got wrong', () => {
  const attachment = (storageId: string) => ({
    storageId,
    name: 'a.png',
    type: 'image/png',
    size: 1,
  })

  it('answers 400 for a body that is not JSON', async () => {
    const response = await app.request('/stream', {
      ...jsonRequest({}),
      body: '{',
    }, ctx)

    expect(response.status).toBe(400)
  })

  it.each([
    [
      'thread',
      { threadId: 'bogus', content: 'Q3' },
      'Thread not found',
    ],
    [
      'message to regenerate',
      { regenerateMessageId: 'bogus' },
      'Message to regenerate not found',
    ],
    [
      'message to edit',
      { editMessageId: 'bogus', content: 'Q' },
      'Message to edit not found',
    ],
  ])('answers 404 for an id that is none: %s', async (_name, fields, message) => {
    const { status, text } = await post({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'K',
      ...fields,
    })

    expect({
      status,
      body: JSON.parse(text),
    }).toEqual({
      status: 404,
      body: { message },
    })
    expect(writes).toEqual([])
  })

  it('answers 400 with the reason for a refusal without a status of its own', async () => {
    const { status, text } = await post({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'K',
      attachments: Array.from({ length: 6 }, (_, index) => attachment(String(index))),
    })

    expect(status).toBe(400)
    expect(JSON.parse(text)).toEqual({ message: 'Too many attachments (max 5)' })
  })

  // The handlers above only see such an id if the validators let it through.
  it.each([
    ['threads.get', (threadFunctions as any).get, 'threadId'],
    ['threads.getForWriting', (threadFunctions as any).getForWriting, 'threadId'],
    ['messages.getById', (messageFunctions as any).getById, 'messageId'],
  ])('accepts any string as the id: %s', (_name, fn, arg) => {
    expect(JSON.parse(fn.exportArgs()).value[arg].fieldType.type).toBe('string')
  })

  it.each([
    ['openai', undefined],
    [
      'custom:x',
      { type: 'openai', baseURL: 'https://api.x.com' },
    ],
  ])('refuses files for a model that is not said to take any: %s', async (provider, custom) => {
    const { status, text } = await post({
      provider,
      custom,
      model: 'm',
      apiKey: 'K',
      attachments: [
        attachment('0'),
      ],
    }, {
      storage: {
        get: async () => ({ type: 'image/png', size: 1 }),
      },
    })

    expect(status).toBe(400)
    expect(text).toContain('does not support the type')
    expect(writes).toEqual([])
  })

  it('refuses files that are too large together, before reading the one that is too much', async () => {
    const blobs = Array.from({ length: 3 }, () => ({
      type: 'image/png',
      size: 4 * 1024 * 1024,
      arrayBuffer: vi.fn(async () => new ArrayBuffer(1)),
    }))
    const { status, text } = await post({
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'K',
      attachmentAccept: ['image/*'],
      attachments: blobs.map((_, index) => attachment(String(index))),
    }, {
      storage: {
        get: async (id: string) => blobs[Number(id)],
      },
    })

    expect(status).toBe(400)
    expect(text).toContain('10 MB')
    expect(blobs.map(blob => blob.arrayBuffer.mock.calls.length)).toEqual([1, 1, 0])
    expect(writes).toEqual([])
  })

  it('reaches the limit shared by everybody only after its own checks', async () => {
    const turn = {
      provider: 'openai',
      model: 'gpt-4o',
      apiKey: 'K',
      content: 'Q3',
    }
    const asked: string[] = []
    limit = (name) => {
      asked.push(name)
      return { ok: true }
    }
    await post({ ...turn, threadId: 'bogus' })
    await post({ ...turn, lockerKey: 'invented' })
    expect(asked).toEqual([])

    await post(turn)
    expect(asked).toEqual(['aiChat', 'aiChatGlobal'])

    limit = (name) => {
      asked.push(name)
      throw new ConvexError({ kind: 'RateLimited', name, retryAfter: 1000 })
    }
    expect((await post(turn)).status).toBe(429)
    expect(asked.slice(2)).toEqual(['aiChat'])
  })

  it('answers 429 with the wait when the rate limit is hit', async () => {
    limit = () => {
      throw new ConvexError({ kind: 'RateLimited', name: 'aiChat', retryAfter: 5400 })
    }
    const response = await app.request('/stream', jsonRequest({ provider: 'openai', model: 'gpt-4o', content: 'Q3' }), ctx)

    expect(response.status).toBe(429)
    expect(response.headers.get('retry-after')).toBe('6')
    expect(await response.json()).toEqual({ message: 'Too many requests. Try again in 6 seconds.' })
    expect(writes).toEqual([])
  })
})

describe('a thread stored before it had a message count', () => {
  const count = async () => await (messageFunctions as any).countByThread._handler(ctx, { threadId: 't1', lockerKey: 'k' })
  beforeEach(() => {
    delete thread.messageCount
    respond = () => openAiStream('new')
  })

  it.each([
    [
      'new turn',
      { ...regenerate, regenerateMessageId: undefined, content: 'Q3' },
      6,
    ],
    ['edit', edit, 2],
    ['regenerate', regenerate, 4],
  ])('has its messages counted, then kept count of: %s', async (_name, fields, expected) => {
    expect(await count()).toBe(4)

    await post(fields)

    expect(await count()).toBe(expected)
    expect(rows).toHaveLength(expected)
  })
})

describe('historyBefore', () => {
  const history = async (messageId: string) =>
    (await (messageFunctions as any).historyBefore._handler(functionCtx, { messageId })).map((row: any) => row._id)

  it('has only what precedes the message, oldest first', async () => {
    expect(await history('u1')).toEqual([])
    expect(await history('a2')).toEqual(['u1', 'a1', 'u2'])
  })

  it('has the latest messages of a long thread', async () => {
    rows = Array.from({ length: 60 }, (_, index) => message(`m${index}`, 'user', 'Q'))

    const ids = await history('m50')
    expect(ids).toHaveLength(40)
    expect([
      ids[0],
      ids.at(-1),
    ]).toEqual(['m10', 'm49'])
  })
})
