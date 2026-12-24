import { expect, it } from 'vitest'
import { add } from './tasks'

/** Runs the mutation, returning the stored tasks and what was rate limited. */
async function run(text: string, subject?: string) {
  const stored: any[] = []
  const limits: any[] = []
  const ctx: any = {
    auth: {
      getUserIdentity: async () => subject
        ? { subject }
        : null,
    },
    db: {
      insert: async (_table: string, task: any) => { stored.push(task) },
    },
    runMutation: async (_ref: any, args: any) => {
      limits.push([args.name, args.key])
      return { ok: true }
    },
  }
  await (add as any)._handler(ctx, { text })
  return { stored, limits }
}

it('lets guests add tasks, all sharing one limit', async () => {
  expect(await run('  Buy milk ')).toEqual({
    stored: [
      { text: 'Buy milk' },
    ],
    limits: [
      ['addTaskAsGuest', undefined],
    ],
  })
})

it('limits signed-in users one by one', async () => {
  expect((await run('Buy milk', 'user_a')).limits).toEqual([
    ['addTask', 'user_a'],
  ])
})

it('refuses empty and overlong tasks', async () => {
  await expect(run('   ')).rejects.toThrow('needs some text')
  await expect(run('x'.repeat(201))).rejects.toThrow('at most 200')
})
