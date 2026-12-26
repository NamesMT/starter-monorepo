import { describe, expect, it } from 'vitest'
import { api, internal } from '../../../convex/_generated/api'
import { createConvexTest } from '../../../utils/convex-test'
import { canRotateAnonymousLockerKey, ownerMismatch } from './utils'

/**
 * Edit and regenerate destroy content, so they are owner-only — but "access" is not
 * "ownership": a share recipient legitimately sees the thread. These pin the boundary.
 */
describe('ownerMismatch', () => {
  it('allows the signed-in user who owns the thread', () => {
    expect(ownerMismatch({ userId: 'user_a' }, 'user_a', '')).toBe(false)
  })

  it('refuses a different signed-in user, even one who was shared the thread', () => {
    expect(ownerMismatch({ userId: 'user_a' }, 'user_b', '')).toBe(true)
  })

  it('refuses an anonymous caller on a user-owned thread', () => {
    expect(ownerMismatch({ userId: 'user_a' }, undefined, 'locker_1')).toBe(true)
  })

  it('allows the holder of an anonymous thread\'s key', () => {
    expect(ownerMismatch({}, undefined, 'locker_1')).toBe(false)
  })

  it('refuses an anonymous thread with no key', () => {
    // The client sends `getLockerKey(...) ?? ''`, so an empty string means "no key".
    expect(ownerMismatch({}, undefined, '')).toBe(true)
    expect(ownerMismatch({}, undefined, undefined)).toBe(true)
  })
})

/**
 * A guest thread's key is its only credential, so rotation must require proof of holding it —
 * and must not let a share recipient take the thread over.
 */
describe('canRotateAnonymousLockerKey', () => {
  it('allows the guest who currently holds the key', () => {
    expect(canRotateAnonymousLockerKey({ lockerKey: 'locker_old' }, 'locker_old')).toBe(true)
  })

  it('refuses a caller with no key or a different one', () => {
    expect(canRotateAnonymousLockerKey({ lockerKey: 'locker_old' }, undefined)).toBe(false)
    expect(canRotateAnonymousLockerKey({ lockerKey: 'locker_old' }, '')).toBe(false)
    expect(canRotateAnonymousLockerKey({ lockerKey: 'locker_old' }, 'locker_other')).toBe(false)
  })

  it('refuses when the thread has no key to prove', () => {
    expect(canRotateAnonymousLockerKey({}, undefined)).toBe(false)
    expect(canRotateAnonymousLockerKey({}, 'locker_any')).toBe(false)
  })
})

describe('rename', () => {
  async function setup(userId?: string) {
    const t = createConvexTest()
    const threadId = await t.run(ctx => ctx.db.insert('threads', {
      sessionId: 's',
      title: 'First message',
      timestamp: 1,
      lockerKey: 'k',
      userId,
    }))
    const title = async () => (await t.run(ctx => ctx.db.get('threads', threadId)))!.title
    return { t, threadId, title }
  }

  it('is for the owner, not for everyone with the share link', async () => {
    const { t, threadId, title } = await setup('owner')
    const args = { threadId, lockerKey: 'k', title: ' Mine ' }
    await expect(t.withIdentity({ subject: 'other' }).mutation(api.threads.rename, args)).rejects.toThrow('Only the thread owner')
    await expect(t.mutation(api.threads.rename, args)).rejects.toThrow('Only the thread owner')
    expect(await title()).toBe('First message')

    expect(await t.withIdentity({ subject: 'owner' }).mutation(api.threads.rename, args)).toBe('Mine')
    expect(await title()).toBe('Mine')
  })

  it('needs the right key of a guest thread, and a title', async () => {
    const { t, threadId, title } = await setup()
    await expect(t.mutation(api.threads.rename, { threadId, lockerKey: 'wrong', title: 'X' })).rejects.toThrow('not authorized')
    await expect(t.mutation(api.threads.rename, { threadId, lockerKey: 'k', title: '  ' })).rejects.toThrow('title')
    expect(await title()).toBe('First message')

    await t.mutation(api.threads.rename, {
      threadId,
      lockerKey: 'k',
      title: 'x'.repeat(300),
    })
    expect(await title()).toBe('x'.repeat(200))
  })

  it('keeps its title when a generated one arrives later', async () => {
    const { t, threadId, title } = await setup()
    await t.mutation(internal.threads.updateThreadInfo, { threadId, title: 'Generated' })
    expect(await title()).toBe('Generated')

    await t.mutation(api.threads.rename, { threadId, lockerKey: 'k', title: 'Generated' })
    await t.mutation(internal.threads.updateThreadInfo, { threadId, title: 'Late', timestamp: 5 })
    expect(await title()).toBe('Generated')
    expect((await t.run(ctx => ctx.db.get('threads', threadId)))!.timestamp).toBe(5)
  })
})

describe.each([
  ['freeze', api.threads.freeze, true],
  ['unfreeze', api.threads.unfreeze, undefined],
])('%s', (_name, mutation, frozen) => {
  /** Calls it on a thread shared by its key, and returns whether that is frozen afterwards. */
  async function run(owner?: string, subject?: string) {
    const t = createConvexTest()
    const threadId = await t.run(ctx => ctx.db.insert('threads', {
      sessionId: 's',
      title: 'T',
      timestamp: 1,
      lockerKey: 'k',
      userId: owner,
      frozen: frozen
        ? undefined
        : true,
    }))
    const caller = subject
      ? t.withIdentity({ subject })
      : t
    await caller.mutation(mutation, { threadId, lockerKey: 'k' })
    return (await t.run(ctx => ctx.db.get('threads', threadId)))!.frozen
  }

  it('is for the owner, not for everyone with the share link', async () => {
    expect(await run('owner', 'owner')).toBe(frozen)
    await expect(run('owner', 'other')).rejects.toThrow('Only the thread owner')
    await expect(run('owner')).rejects.toThrow('Only the thread owner')
  })

  it('is for whoever holds the key of a guest thread', async () => {
    expect(await run()).toBe(frozen)
  })
})
