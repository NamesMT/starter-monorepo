import { afterEach, expect, it, vi } from 'vitest'
import { generateUploadUrl } from '../files/mutate'
import { generateTitle } from './action'
import { branchThreadFromMessage, create } from './mutate'

const thread = { _id: 't1', lockerKey: 'k', title: 'T' }

/** Runs a mutation, returning the rows it stored and the limits it asked. */
async function run(fn: any, args: any, subject?: string) {
  const inserted: any[] = []
  const limits: any[] = []
  const ctx: any = {
    auth: {
      getUserIdentity: async () => subject
        ? { subject }
        : null,
    },
    db: {
      get: async () => ({ ...thread, threadId: 't1' }),
      insert: async (_table: string, row: any) => { inserted.push(row) },
      query: () => ({
        withIndex: () => ({
          collect: async () => [],
        }),
      }),
    },
    storage: {
      generateUploadUrl: async () => 'url',
    },
    runMutation: async (_ref: any, { name, key }: any) => {
      if (name)
        limits.push([name, key])
      return { ok: true }
    },
  }
  await fn._handler(ctx, args)
  return { inserted, limits }
}

afterEach(() => { vi.unstubAllEnvs() })

it('limits new threads: guests together, signed-in users one by one', async () => {
  const args = { title: 'T', sessionId: 's' }
  expect((await run(create, args)).limits).toEqual([
    ['createThreadAsGuest', undefined],
  ])
  expect((await run(create, args, 'user_a')).limits).toEqual([
    ['createThread', 'user_a'],
  ])
  // Branching is another way to get a new thread.
  expect((await run(branchThreadFromMessage, { messageId: 'm1', lockerKey: 'k' })).limits).toEqual([
    ['branchThread', 'k'],
    ['createThreadAsGuest', undefined],
  ])
})

it('limits upload URLs per caller, then for everybody', async () => {
  expect((await run(generateUploadUrl, { threadId: 't1', lockerKey: 'k' })).limits).toEqual([
    ['generateUploadUrl', 'k'],
    ['generateUploadUrlGlobal', undefined],
  ])
})

it('shortens a title without cutting a character in half', async () => {
  const { inserted } = await run(create, { title: `${'x'.repeat(199)}😀 and more`, sessionId: 's' })

  expect(inserted[0].title).toBe(`${'x'.repeat(199)}😀`)
})

it('does not generate a title without the key for it', async () => {
  vi.stubEnv('OPENROUTER_API_KEY', '')

  await expect((generateTitle as any)._handler({}, { threadId: 't1' })).resolves.toBeUndefined()
})

it('spends nothing on a title for a thread that its owner named', async () => {
  vi.stubEnv('OPENROUTER_API_KEY', 'key')
  const runMutation = vi.fn()
  const ctx = {
    runQuery: async () => ({ ...thread, isRenamed: true }),
    runMutation,
  }

  await (generateTitle as any)._handler(ctx, { threadId: 't1', lockerKey: 'k' })
  expect(runMutation).not.toHaveBeenCalled()
})
