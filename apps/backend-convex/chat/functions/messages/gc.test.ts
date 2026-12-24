import { getFunctionName } from 'convex/server'
import { expect, it } from 'vitest'
import * as gc from './gc'

const HOUR = 60 * 60 * 1000

it('deletes only old files that no message refers to', async () => {
  let files = [
    { _id: 'orphan', _creationTime: Date.now() - 25 * HOUR },
    { _id: 'referenced', _creationTime: Date.now() - 25 * HOUR },
    { _id: 'referenced-on-page-2', _creationTime: Date.now() - 25 * HOUR },
    { _id: 'recent', _creationTime: Date.now() - 23 * HOUR },
  ]
  const messages = ['referenced', 'referenced-on-page-2'].map(storageId => ({
    attachments: [
      { storageId },
    ],
  }))

  /** One row per page, so the paging is covered too. */
  const query = (rows: any[]) => ({
    withIndex: (_name: string, range: (q: any) => unknown) => {
      range({
        lte: (field: string, value: number) => { rows = rows.filter(row => row[field] <= value) },
      })
      return query(rows)
    },
    paginate: async ({ cursor }: { cursor: string | null }) => {
      const at = Number(cursor)
      return {
        page: rows.slice(at, at + 1),
        isDone: at + 1 >= rows.length,
        continueCursor: String(at + 1),
      }
    },
  })
  const ctx: any = {
    db: {
      query: () => query(messages),
      system: {
        query: () => query([...files]),
      },
    },
    storage: {
      delete: async (id: string) => { files = files.filter(file => file._id !== id) },
    },
  }
  ctx.runQuery = ctx.runMutation = (reference: any, args: any) =>
    (gc as any)[getFunctionName(reference).split(':')[1]!]._handler(ctx, args)

  expect(await (gc.clearOrphanedAttachments as any)._handler(ctx, {})).toEqual({ deleted: 1 })
  expect(files.map(file => file._id)).toEqual(['referenced', 'referenced-on-page-2', 'recent'])
})
