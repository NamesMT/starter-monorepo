import { describe, expect, it } from 'vitest'
import { api } from '../../../convex/_generated/api'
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
