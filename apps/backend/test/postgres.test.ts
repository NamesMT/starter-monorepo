import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startApp } from './signedIn.helper'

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

    const api = await signIn('user_1')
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
})

describe.skipIf(!POSTGRES_MAIN_URL)('/api/dummy/postgres with the real server', () => {
  it('keeps each user\'s notes apart, in pages, up to the limit', { timeout: 60_000 }, async () => {
    const { signIn } = await startApp({ POSTGRES_MAIN_URL })
    const run = crypto.randomUUID()
    const api = await signIn(`user_a_${run}`)
    const other = await signIn(`user_b_${run}`)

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
})
