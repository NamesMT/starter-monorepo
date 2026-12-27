import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { internal } from '../../../convex/_generated/api'
import { createConvexTest } from '../../../utils/convex-test'

const HOUR = 60 * 60 * 1000

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })
})
afterEach(() => { vi.useRealTimers() })

it('deletes only old files that no message refers to', async () => {
  const t = createConvexTest()
  const now = Date.now()
  const storeFiles = (count: number) => t.run(ctx =>
    Promise.all(Array.from({ length: count }, () => ctx.storage.store(new Blob(['x'])))))

  // More files, and below more messages, than one page holds.
  vi.setSystemTime(now - 25 * HOUR)
  const old = await storeFiles(1001)
  vi.setSystemTime(now - 23 * HOUR)
  const [recent] = await storeFiles(1)
  vi.setSystemTime(now)

  const referenced = old[0]!
  const referencedOnPage2 = old[1]!
  await t.run(async (ctx) => {
    const threadId = await ctx.db.insert('threads', { sessionId: 's', title: 'T', timestamp: now })
    for (let index = 0; index <= 500; index++) {
      const storageId = { 0: referenced, 500: referencedOnPage2 }[index]
      await ctx.db.insert('messages', {
        threadId,
        role: 'user',
        timestamp: now,
        parts: [],
        provider: 'p',
        model: 'm',
        attachments: storageId && [
          {
            storageId,
            name: 'x',
            type: 'text/plain',
            size: 1,
          },
        ],
      })
    }
  })

  expect(await t.action(internal.messages.clearOrphanedAttachments, {})).toEqual({ deleted: 999 })
  const left = await t.run(ctx => ctx.db.system.query('_storage').collect())
  expect(new Set(left.map(file => file._id))).toEqual(new Set([referenced, referencedOnPage2, recent]))
})
