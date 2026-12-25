import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createConvexTest } from '../utils/convex-test'
import { api } from './_generated/api'

// The limits refill with time.
beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })
})
afterEach(() => { vi.useRealTimers() })

it('lets guests add tasks, all sharing one limit', async () => {
  const t = createConvexTest()
  const addAsGuest = (guest: number) =>
    t.withRequestMetadata({ ip: `192.0.2.${guest}` }).mutation(api.tasks.add, { text: '  Buy milk ' })

  for (let guest = 1; guest <= 10; guest++)
    await addAsGuest(guest)
  await expect(addAsGuest(11)).rejects.toThrow('RateLimited')

  const tasks = await t.query(api.tasks.get)
  expect(tasks.map(task => task.text)).toEqual(Array.from({ length: 10 }).fill('Buy milk'))
})

it('limits signed-in users one by one', async () => {
  const t = createConvexTest()
  const addAs = (subject: string) => t.withIdentity({ subject }).mutation(api.tasks.add, { text: 'Buy milk' })

  for (let count = 1; count <= 3; count++)
    await addAs('user_a')
  await expect(addAs('user_a')).rejects.toThrow('RateLimited')

  await addAs('user_b')
  expect(await t.query(api.tasks.get)).toHaveLength(4)
})

it('refuses empty and overlong tasks', async () => {
  const t = createConvexTest()

  await expect(t.mutation(api.tasks.add, { text: '   ' })).rejects.toThrow('needs some text')
  await expect(t.mutation(api.tasks.add, {
    text: 'x'.repeat(201),
  })).rejects.toThrow('at most 200')
  expect(await t.query(api.tasks.get)).toEqual([])
})
