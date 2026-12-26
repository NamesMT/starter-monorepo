import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NO_RATE_LIMIT, startApp } from './signedIn.helper'

const names = [
  'DYNAMO_MAIN_TABLE',
  'DYNAMO_MAIN_REGION',
  'DYNAMO_MAIN_ENDPOINT',
  'DYNAMO_MAIN_ACCESS_KEY_ID',
  'DYNAMO_MAIN_SECRET_ACCESS_KEY',
]
/** Set by `pnpm -F=backend with-services test`. */
const services = Object.fromEntries(names.map(name => [name, process.env[name]]))
const unset = Object.fromEntries(names.map(name => [name, undefined]))
/** What AWS Lambda gives a function, next to the table's name from sst.config.ts. */
const lambda = {
  ...unset,
  DYNAMO_MAIN_TABLE: 'main',
  AWS_REGION: 'eu-west-1',
  AWS_ACCESS_KEY_ID: 'role',
  AWS_SECRET_ACCESS_KEY: 'secret',
  AWS_SESSION_TOKEN: 'token',
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('/api/dummy/dynamo', () => {
  it('names the missing settings', async () => {
    const { app } = await startApp(unset)
    const res = await app.request('/api/dummy/dynamo')

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({
      code: 'DYNAMO_NOT_CONFIGURED',
      message: expect.stringContaining('DYNAMO_MAIN_TABLE, DYNAMO_MAIN_REGION, DYNAMO_MAIN_ACCESS_KEY_ID, DYNAMO_MAIN_SECRET_ACCESS_KEY'),
    })
  })

  it('needs a session, and refuses bad input before asking DynamoDB', async () => {
    const dynamo = vi.fn<typeof fetch>()
    const { app, signIn } = await startApp(lambda, dynamo)
    for (const [method, path] of [
      ['GET', ''],
      ['POST', ''],
      ['DELETE', '/20261225000000000-00000000'],
    ])
      expect((await app.request(`/api/dummy/dynamo${path}`, { method })).status).toBe(401)

    const api = (await signIn('user_1', NO_RATE_LIMIT)).api.dummy
    expect((await api.dynamo.$post({
      json: { text: '' },
    })).status).toBe(400)
    expect((await api.dynamo.$post({
      json: {
        text: 'a'.repeat(1001),
      },
    })).status).toBe(400)
    expect((await api.dynamo.$post({
      json: {
        text: 'a'.repeat(20_000),
      },
    })).status).toBe(413)
    expect((await api.dynamo.$get({
      query: { after: 'notes' },
    })).status).toBe(400)
    expect((await api.dynamo[':id'].$delete({
      param: { id: 'x' },
    })).status).toBe(400)
    expect(dynamo).not.toHaveBeenCalled()
  })

  it('signs with the permissions of a Lambda function, and waits when DynamoDB is busy', async () => {
    const busy = () => Response.json({ __type: 'x#ProvisionedThroughputExceededException' }, { status: 400 })
    const dynamo = vi.fn<typeof fetch>(async () => busy())
      .mockImplementationOnce(async () => busy())
      .mockImplementationOnce(async () => Response.json({ Items: [] }))
    const api = (await (await startApp(lambda, dynamo)).signIn('user_1', NO_RATE_LIMIT)).api.dummy

    const res = await api.dynamo.$get({ query: {} })
    expect(res.status).toBe(200)
    await expect(res.json()).resolves.toEqual({ notes: [], next: null })
    const request = dynamo.mock.calls[1]![0] as Request
    expect(request.url).toBe('https://dynamodb.eu-west-1.amazonaws.com/')
    expect(request.headers.get('x-amz-security-token')).toBe('token')

    const refused = await api.dynamo.$get({ query: {} })
    expect(refused.status).toBe(503)
    await expect(refused.json()).resolves.toMatchObject({ code: 'DYNAMO_BUSY' })
  })

  it('tries again when two requests change the same count, but not at the limit', async () => {
    const cancelled = (code: string) => Response.json({
      __type: 'x#TransactionCanceledException',
      CancellationReasons: [
        { Code: code },
        { Code: 'None' },
      ],
    }, { status: 400 })
    const dynamo = vi.fn<typeof fetch>(async () => cancelled('ConditionalCheckFailed'))
      .mockImplementationOnce(async () => cancelled('TransactionConflict'))
      .mockImplementationOnce(async () => Response.json({}))
    const api = (await (await startApp(lambda, dynamo)).signIn('user_1', NO_RATE_LIMIT)).api.dummy

    expect((await api.dynamo.$post({
      json: { text: 'a' },
    })).status).toBe(201)
    expect((await api.dynamo.$post({
      json: { text: 'a' },
    })).status).toBe(409)
    expect(dynamo).toHaveBeenCalledTimes(3)
  })
})

describe.skipIf(!services.DYNAMO_MAIN_ENDPOINT)('/api/dummy/dynamo with the real server', () => {
  it('keeps each user\'s notes apart, in pages, up to the limit', { timeout: 60_000 }, async () => {
    const { signIn } = await startApp(services)
    const run = crypto.randomUUID()
    const api = (await signIn(`user_a_${run}`, NO_RATE_LIMIT)).api.dummy
    const other = (await signIn(`user_b_${run}`, NO_RATE_LIMIT)).api.dummy

    const texts = Array.from({ length: 25 }, (_, i) => `note ${i} é"`)
    for (const text of texts) {
      expect((await api.dynamo.$post({
        json: { text },
      })).status).toBe(201)
    }
    expect((await other.dynamo.$post({
      json: { text: 'theirs' },
    })).status).toBe(201)

    const first = await (await api.dynamo.$get({ query: {} })).json()
    const second = await (await api.dynamo.$get({
      query: { after: first.next! },
    })).json()
    expect(first.notes).toHaveLength(20)
    expect([
      ...first.notes,
      ...second.notes,
    ].map(note => note.text)).toEqual(texts.toReversed())
    expect(second.next).toBeNull()

    const { id } = first.notes[0]!
    expect((await other.dynamo[':id'].$delete({
      param: { id },
    })).status).toBe(404)
    expect((await api.dynamo[':id'].$delete({
      param: { id },
    })).status).toBe(204)
    expect((await api.dynamo[':id'].$delete({
      param: { id },
    })).status).toBe(404)

    // 24 are left. Several at once, so that they compete for the last places.
    let created = 0
    let status = 0
    for (let round = 0; status !== 409 && round < 30; round++) {
      for (const res of await Promise.all(Array.from({ length: 3 }, () => api.dynamo.$post({
        json: { text: 'more' },
      })))) {
        status = res.status
        expect([201, 409]).toContain(status)
        if (res.ok)
          created++
      }
    }
    expect(created).toBe(76)
    expect((await (await other.dynamo.$get({ query: {} })).json()).notes.map(note => note.text)).toEqual(['theirs'])
  })
})
