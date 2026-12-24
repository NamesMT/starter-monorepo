import { expect, it } from 'vitest'
import { branchThreadFromMessage } from './mutate'
import { get } from './query'

const source = {
  _id: 't1',
  sessionId: 'secret-session',
  lockerKey: 'source-key',
  title: 'T',
}

function makeCtx(subject?: string) {
  const inserted: any[] = []
  const messages = [
    {
      _id: 'm1',
      threadId: 't1',
      timestamp: 1,
      parts: [],
    },
  ]
  const ctx: any = {
    auth: {
      getUserIdentity: async () => subject
        ? { subject }
        : null,
    },
    db: {
      normalizeId: (_table: string, id: string) => id,
      get: async (_table: string, id: string) => [source, ...messages].find(row => row._id === id),
      insert: async (_table: string, row: any) => {
        inserted.push(row)
        return `new${inserted.length}`
      },
      query: () => ({
        withIndex: () => ({
          collect: async () => messages,
        }),
      }),
    },
    runMutation: async () => ({ ok: true }),
  }
  return { ctx, inserted }
}

it('never gives a branch the key of its source', async () => {
  for (const subject of ['user_a', undefined]) {
    const { ctx, inserted } = makeCtx(subject)
    const { lockerKey } = await (branchThreadFromMessage as any)._handler(ctx, { messageId: 'm1', sessionId: 's', lockerKey: 'source-key' })

    expect(inserted[0].lockerKey).toBe(lockerKey)
    // A signed-in branch is reached through the account; a guest's needs a key of its own.
    if (subject)
      expect(lockerKey).toBeUndefined()
    else
      expect(lockerKey).toMatch(/^locker_[\w-]{43}$/)
  }
})

it('does not tell a share recipient the session that lists the owner\'s other threads', async () => {
  const thread = await (get as any)._handler(makeCtx().ctx, { threadId: 't1', lockerKey: 'source-key' })

  expect(thread.title).toBe('T')
  expect(JSON.stringify(thread)).not.toContain('secret-session')
})
