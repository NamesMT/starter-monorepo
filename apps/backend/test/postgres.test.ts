import type { AddressInfo } from 'node:net'
import { once } from 'node:events'
import { createServer } from 'node:net'
import process from 'node:process'
import { inspect } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { NO_RATE_LIMIT, startApp } from './signedIn.helper'

/** Set by `pnpm -F=backend with-services test`. */
const { POSTGRES_MAIN_URL } = process.env

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'debug').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('/api/dummy/postgres', () => {
  it('names the missing setting', async () => {
    const { app } = await startApp({ POSTGRES_MAIN_URL: undefined })
    const res = await app.request('/api/dummy/postgres')

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({
      code: 'POSTGRES_NOT_CONFIGURED',
      message: expect.stringContaining('POSTGRES_MAIN_URL'),
    })
  })

  it('needs a session, and refuses bad input before asking Postgres', async () => {
    // Nothing listens there, so a query would not answer in time.
    const { app, signIn } = await startApp({ POSTGRES_MAIN_URL: 'postgres://127.0.0.1:1/none' })
    for (const [method, path] of [
      ['GET', ''],
      ['POST', ''],
      ['DELETE', '/1'],
    ])
      expect((await app.request(`/api/dummy/postgres${path}`, { method })).status).toBe(401)

    const api = (await signIn('user_1', NO_RATE_LIMIT)).api.dummy
    expect((await api.postgres.$post({
      json: { text: '' },
    })).status).toBe(400)
    expect((await api.postgres.$post({
      json: {
        text: 'a'.repeat(1001),
      },
    })).status).toBe(400)
    expect((await api.postgres.$post({
      json: { text: 'a\0b' },
    })).status).toBe(400)
    expect((await api.postgres.$post({
      json: {
        text: 'a'.repeat(20_000),
      },
    })).status).toBe(413)
    expect((await api.postgres.$get({
      query: { after: '9999999999' },
    })).status).toBe(400)
    expect((await api.postgres[':id'].$delete({
      param: { id: '1 or 1=1' },
    })).status).toBe(400)
  })

  it('keeps the values of a failed query out of the answer and the log', async () => {
    // Hangs up on every connection.
    const server = createServer(socket => socket.destroy()).listen(0, '127.0.0.1')
    onTestFinished(() => void server.close())
    await once(server, 'listening')
    const { signIn } = await startApp({ POSTGRES_MAIN_URL: `postgres://127.0.0.1:${(server.address() as AddressInfo).port}/none` })
    const api = (await signIn('private_value', NO_RATE_LIMIT)).api.dummy
    const res = await api.postgres.$get({ query: {} })

    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('private_value')
    const log = inspect(vi.mocked(console.error).mock.calls, { depth: null })
    expect(log).toContain('Failed query')
    expect(log).not.toContain('private_value')
  })
})

describe.skipIf(!POSTGRES_MAIN_URL)('/api/dummy/postgres with the real server', () => {
  it('keeps each user\'s notes apart, in pages, up to the limit', { timeout: 60_000 }, async () => {
    const { signIn } = await startApp({ POSTGRES_MAIN_URL })
    const run = crypto.randomUUID()
    const api = (await signIn(`user_a_${run}`, NO_RATE_LIMIT)).api.dummy
    const other = (await signIn(`user_b_${run}`, NO_RATE_LIMIT)).api.dummy

    const texts = Array.from({ length: 25 }, (_, i) => `note ${i} é"`)
    for (const text of texts) {
      expect((await api.postgres.$post({
        json: { text },
      })).status).toBe(201)
    }
    expect((await other.postgres.$post({
      json: { text: 'theirs' },
    })).status).toBe(201)

    const first = await (await api.postgres.$get({ query: {} })).json()
    const second = await (await api.postgres.$get({
      query: { after: first.next! },
    })).json()
    expect(first.notes).toHaveLength(20)
    expect([
      ...first.notes,
      ...second.notes,
    ].map(note => note.text)).toEqual(texts.toReversed())
    expect(second.next).toBeNull()

    const id = `${first.notes[0]!.id}`
    expect((await other.postgres[':id'].$delete({
      param: { id },
    })).status).toBe(404)
    expect((await api.postgres[':id'].$delete({
      param: { id },
    })).status).toBe(204)
    expect((await api.postgres[':id'].$delete({
      param: { id },
    })).status).toBe(404)

    // 24 are left.
    for (let i = 0; i < 76; i++) {
      expect((await api.postgres.$post({
        json: { text: 'more' },
      })).status).toBe(201)
    }
    expect((await api.postgres.$post({
      json: { text: 'one too many' },
    })).status).toBe(409)
    expect((await (await other.postgres.$get({ query: {} })).json()).notes.map(note => note.text)).toEqual(['theirs'])
  })

  it('keeps the limit exact when requests come at the same moment', { timeout: 60_000 }, async () => {
    const { signIn } = await startApp({ POSTGRES_MAIN_URL })
    const api = (await signIn(`user_${crypto.randomUUID()}`, NO_RATE_LIMIT)).api.dummy
    const create = async () => (await api.postgres.$post({
      json: { text: 'at once' },
    })).status
    const burst = async (requests: number) => (await Promise.all(Array.from({ length: requests }, create)))
      .filter(status => status === 201)
      .length

    expect(await burst(300)).toBe(100)

    // Deleting a note twice at the same moment makes room for one.
    const { notes } = await (await api.postgres.$get({ query: {} })).json()
    const deleted = await Promise.all([
      ...notes,
      ...notes,
    ].map(async ({ id }) => (await api.postgres[':id'].$delete({
      param: { id: `${id}` },
    })).status))
    expect(deleted.filter(status => status === 204)).toHaveLength(20)
    expect(await burst(50)).toBe(20)
  })
})
