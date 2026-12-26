import { describe, expect, it } from 'vitest'
import { api, internal } from '../../../convex/_generated/api'
import { createConvexTest } from '../../../utils/convex-test'

/** A guest's thread with one message, shared by its key. */
async function setup() {
  const t = createConvexTest()
  const ids = await t.run(async (ctx) => {
    const threadId = await ctx.db.insert('threads', {
      sessionId: 'secret-session',
      lockerKey: 'source-key',
      title: 'T',
      timestamp: 1,
    })
    const messageId = await ctx.db.insert('messages', {
      threadId,
      role: 'user',
      timestamp: 1,
      parts: [],
      provider: 'p',
      model: 'm',
    })
    return { threadId, messageId }
  })
  return { t, ...ids }
}

it('never gives a branch the key of its source', async () => {
  for (const subject of ['user_a', undefined]) {
    const { t, messageId } = await setup()
    const caller = subject
      ? t.withIdentity({ subject })
      : t
    const { threadId, lockerKey } = await caller.mutation(api.threads.branchThreadFromMessage, { messageId, sessionId: 's', lockerKey: 'source-key' })

    const branch = await t.run(ctx => ctx.db.get('threads', threadId))
    expect(branch).toMatchObject({ title: 'T', sessionId: 's' })
    expect(branch!.lockerKey).toBe(lockerKey)
    // A signed-in branch is reached through the account; a guest's needs a key of its own.
    if (subject)
      expect(lockerKey).toBeUndefined()
    else
      expect(lockerKey).toMatch(/^locker_[\w-]{43}$/)
  }
})

it('does not tell a share recipient the session that lists the owner\'s other threads', async () => {
  const { t, threadId } = await setup()
  const thread = await t.query(api.threads.get, { threadId, lockerKey: 'source-key' })

  expect(thread.title).toBe('T')
  expect(JSON.stringify(thread)).not.toContain('secret-session')
})

describe('a link that only lets others read', () => {
  async function share(subject?: string) {
    const setupResult = await setup()
    const { t, threadId } = setupResult
    if (subject)
      await t.run(ctx => ctx.db.patch('threads', threadId, { userId: subject }))
    const owner = subject
      ? t.withIdentity({ subject })
      : t
    const { viewKey } = await owner.mutation(api.threads.getViewKey, { threadId, currentLockerKey: 'source-key' })
    return { ...setupResult, owner, viewKey }
  }

  it('shows the thread and its messages, but none of its other keys', async () => {
    for (const subject of [undefined, 'user_a']) {
      const { t, threadId, messageId, viewKey } = await share(subject)
      expect(viewKey).toMatch(/^view_[\w-]{43}$/)

      const args = { threadId, lockerKey: viewKey }
      const thread = await t.query(api.threads.get, args)
      expect(thread.title).toBe('T')
      expect(JSON.stringify(thread)).not.toMatch(/source-key|secret-session|view_/)
      expect(await t.query(api.messages.listByThread, args)).toHaveLength(1)
      expect(await t.query(api.messages.countByThread, args)).toBe(1)
      expect(await t.query(api.messages.latestIdByThread, args)).toBe(messageId)
      expect(await t.query(api.messages.get, { messageId, lockerKey: viewKey })).toMatchObject({ _id: messageId })
    }
  })

  it('changes nothing in the thread', async () => {
    for (const subject of [undefined, 'user_a']) {
      const { t, threadId, messageId, viewKey } = await share(subject)
      const before = await t.run(async ctx => [await ctx.db.get('threads', threadId), await ctx.db.get('messages', messageId)])

      const args = { threadId, lockerKey: viewKey }
      // Also signed in as someone else
      for (const caller of [
        t,
        t.withIdentity({ subject: 'user_b' }),
      ]) {
        for (const attempt of [
          () => caller.mutation(api.threads.del, args),
          () => caller.mutation(api.threads.rename, { ...args, title: 'Mine' }),
          () => caller.mutation(api.threads.freeze, args),
          () => caller.mutation(api.threads.unfreeze, args),
          () => caller.mutation(api.threads.migrateToUser, args),
          () => caller.mutation(api.threads.setLockerKey, { threadId, currentLockerKey: viewKey }),
          () => caller.mutation(api.threads.getViewKey, { threadId, currentLockerKey: viewKey }),
          () => caller.mutation(api.messages.requestStop, { messageId, lockerKey: viewKey }),
          () => caller.mutation(api.files.generateUploadUrl, args),
          () => caller.query(internal.threads.getForWriting, args),
        ])
          await expect(attempt()).rejects.toThrow()
      }
      expect(await t.run(async ctx => [await ctx.db.get('threads', threadId), await ctx.db.get('messages', messageId)])).toEqual(before)
    }
  })

  it('can be continued in a copy of one\'s own', async () => {
    const { t, messageId, viewKey } = await share('user_a')
    const { threadId, lockerKey } = await t.mutation(api.threads.branchThreadFromMessage, { messageId, sessionId: 's', lockerKey: viewKey })

    const branch = await t.run(ctx => ctx.db.get('threads', threadId))
    expect(branch).toMatchObject({ lockerKey })
    expect(branch!.viewKey).toBeUndefined()
  })

  it('stays the same until a new one replaces it', async () => {
    const { t, threadId, owner, viewKey } = await share('user_a')
    expect(await owner.mutation(api.threads.getViewKey, { threadId })).toEqual({ viewKey })

    const { viewKey: newViewKey } = await owner.mutation(api.threads.getViewKey, { threadId, isNew: true })
    await expect(t.query(api.threads.get, { threadId, lockerKey: viewKey })).rejects.toThrow()
    expect(await t.query(api.threads.get, { threadId, lockerKey: newViewKey })).toMatchObject({ title: 'T' })
    // The link for writing is another one.
    expect(await t.query(api.threads.get, { threadId, lockerKey: 'source-key' })).toMatchObject({ title: 'T' })
  })

  it('ends with the other key, whose holders could have made it', async () => {
    const { t, threadId, owner, viewKey } = await share()
    // The guest signs in before replacing the link.
    const account = t.withIdentity({ subject: 'user_a' })
    await account.mutation(api.threads.migrateToUser, { threadId, lockerKey: 'source-key' })
    expect(await owner.query(api.threads.get, { threadId, lockerKey: viewKey })).toMatchObject({ title: 'T' })

    await account.mutation(api.threads.setLockerKey, { threadId })
    await expect(t.query(api.threads.get, { threadId, lockerKey: viewKey })).rejects.toThrow()
  })

  it('is told to nobody who may only write', async () => {
    const { t, threadId } = await share('user_a')
    expect(JSON.stringify([
      await t.query(api.threads.get, { threadId, lockerKey: 'source-key' }),
      await t.query(api.threads.listBySessionId, { sessionId: 'secret-session' }),
    ])).not.toContain('view_')
  })
})
