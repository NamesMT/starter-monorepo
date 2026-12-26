import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startApp } from './signedIn.helper'

const names = [
  'S3_MAIN_BUCKET_URL',
  'S3_MAIN_ACCESS_KEY_ID',
  'S3_MAIN_SECRET_ACCESS_KEY',
  'S3_MAIN_REGION',
]
/** Set by `pnpm -F=backend with-services test`. */
const services = Object.fromEntries(names.map(name => [name, process.env[name]]))
const unset = Object.fromEntries(names.map(name => [name, undefined]))
/** What AWS Lambda gives a function, next to the bucket's address from sst.config.ts. */
const lambda = {
  ...unset,
  S3_MAIN_BUCKET_URL: 'https://bucket.s3.eu-west-1.amazonaws.com',
  AWS_ACCESS_KEY_ID: 'role',
  AWS_SECRET_ACCESS_KEY: 'secret',
  AWS_SESSION_TOKEN: 'token',
}

function png(size: number) {
  return new File([
    new Uint8Array(size).fill(7),
  ], 'a.png', { type: 'image/png' })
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

describe('/api/dummy/storage', () => {
  it('names the missing settings', async () => {
    const { app } = await startApp(unset)
    const res = await app.request('/api/dummy/storage')

    expect(res.status).toBe(503)
    await expect(res.json()).resolves.toMatchObject({
      code: 'STORAGE_NOT_CONFIGURED',
      message: expect.stringContaining('S3_MAIN_BUCKET_URL, S3_MAIN_ACCESS_KEY_ID, S3_MAIN_SECRET_ACCESS_KEY'),
    })
  })

  it('logs why the storage refused, without the token it repeats', async () => {
    const { signIn } = await startApp(lambda, async () => new Response('<Error><Code>InvalidToken</Code><Token-0>private_token</Token-0></Error>', { status: 400 }))
    const api = (await signIn('user_1')).api.dummy

    expect((await api.storage.$get()).status).toBe(500)
    const log = String(vi.mocked(console.error).mock.calls)
    expect(log).toContain('Storage answered 400: InvalidToken')
    expect(log).not.toContain('private_token')
  })

  it('needs a session, and refuses bad files and places before asking the storage', async () => {
    const storage = vi.fn<typeof fetch>()
    const { app, signIn } = await startApp(lambda, storage)
    for (const [method, path] of [
      ['GET', ''],
      ['GET', '/1'],
      ['PUT', '/1'],
      ['DELETE', '/1'],
    ])
      expect((await app.request(`/api/dummy/storage${path}`, { method })).status).toBe(401)

    const api = (await signIn('user_1')).api.dummy
    const upload = (file: File, slot = '1') => api.storage[':slot'].$put({
      param: { slot },
      form: { file },
    })
    for (const mime of [
      'image/svg+xml',
      'text/html',
      'constructor',
      '',
    ])
      expect((await upload(new File(['<svg onload="alert(1)"/>'], 'a.png', { type: mime }))).status, mime).toBe(415)
    expect((await upload(png(4_000_001))).status).toBe(413)
    expect((await upload(png(5_000_000))).status).toBe(413)
    expect((await upload(png(1), '11')).status).toBe(400)
    expect((await upload(png(1), '..%2Fuser_2%2F1')).status).toBe(400)
    expect((await upload('text' as unknown as File)).status).toBe(400)
    expect(storage).not.toHaveBeenCalled()
  })

  it('signs with the permissions of a Lambda function, under the user of the session', async () => {
    const storage = vi.fn<typeof fetch>(async () => new Response())
    const api = (await (await startApp(lambda, storage)).signIn('user_1')).api.dummy

    expect((await api.storage[':slot'].$put({
      param: { slot: '3' },
      form: {
        file: png(10),
      },
    })).status).toBe(204)

    const request = storage.mock.calls[0]![0] as Request
    expect(request.url).toBe('https://bucket.s3.eu-west-1.amazonaws.com/users/user_1/3')
    expect(request.headers.get('x-amz-security-token')).toBe('token')
    expect(request.headers.get('authorization')).toContain('/eu-west-1/s3/')
  })

  it('limits each user', async () => {
    const storage = vi.fn<typeof fetch>()
    const limit = vi.fn(async () => ({ success: false }))
    const { signIn } = await startApp(lambda, storage)
    const api = (await signIn('user_1', {
      RATE_LIMITER: { limit },
    })).api.dummy

    expect((await api.storage.$get()).status).toBe(429)
    expect(limit).toHaveBeenCalledExactlyOnceWith({ key: 'storage:user:user_1' })
    expect(storage).not.toHaveBeenCalled()
  })

  it('lists by place, whatever order the storage answers in', async () => {
    const entry = (slot: number) => `<Contents><Key>users/user_1/${slot}</Key><Size>1</Size><LastModified>2026-01-01T00:00:00Z</LastModified></Contents>`
    const storage = vi.fn<typeof fetch>(async () => new Response(entry(10) + entry(2) + entry(1)))
    const api = (await (await startApp(lambda, storage)).signIn('user_1')).api.dummy

    const files = await (await api.storage.$get()).json()

    expect(files.map(file => file.slot)).toEqual(['1', '2', '10'])
  })

  it('never lets a browser open what is stored', async () => {
    const storage = vi.fn<typeof fetch>(async () => new Response('<script>', {
      headers: { 'Content-Type': 'text/html' },
    }))
    const api = (await (await startApp(lambda, storage)).signIn('user_1')).api.dummy

    const res = await api.storage[':slot'].$get({
      param: { slot: '1' },
    })

    expect(res.headers.get('content-type')).toBe('application/octet-stream')
    expect(res.headers.get('content-disposition')).toMatch(/^attachment/)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
  })
})

describe.skipIf(!services.S3_MAIN_BUCKET_URL)('/api/dummy/storage with the real server', () => {
  it('stores, lists, returns and deletes each user\'s own files', { timeout: 60_000 }, async () => {
    const { signIn } = await startApp(services)
    const run = crypto.randomUUID()
    const api = (await signIn(`user_a_${run}`)).api.dummy
    const other = (await signIn(`user_b_${run}`)).api.dummy
    const list = async (user: typeof api) => (await user.storage.$get()).json()
    const param = { slot: '10' }

    expect(await list(api)).toEqual([])
    expect((await api.storage[':slot'].$put({
      param: { slot: '1' },
      form: {
        file: png(5),
      },
    })).status).toBe(204)
    expect((await api.storage[':slot'].$put({
      param,
      form: {
        file: png(100),
      },
    })).status).toBe(204)
    expect((await api.storage[':slot'].$put({
      param,
      form: {
        file: png(4_000_000),
      },
    })).status).toBe(204)
    expect(await list(api)).toEqual([
      {
        slot: '1',
        size: 5,
        uploadedAt: expect.stringMatching(/^\d{4}-/),
      },
      {
        slot: '10',
        size: 4_000_000,
        uploadedAt: expect.stringMatching(/^\d{4}-/),
      },
    ])

    const res = await api.storage[':slot'].$get({ param })
    expect(res.headers.get('content-type')).toBe('image/png')
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="file-10.png"')
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(new Uint8Array(4_000_000).fill(7))

    expect(await list(other)).toEqual([])
    expect((await other.storage[':slot'].$get({ param })).status).toBe(404)
    expect((await other.storage[':slot'].$delete({ param })).status).toBe(204)
    expect(await list(api)).toHaveLength(2)

    for (const slot of ['1', '10']) {
      expect((await api.storage[':slot'].$delete({
        param: { slot },
      })).status).toBe(204)
    }
    expect(await list(api)).toEqual([])
  })
})
