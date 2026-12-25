import { expect, it } from 'vitest'
import { api } from '../../../convex/_generated/api'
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
