import type { Context } from 'hono'
import type { HonoEnv } from '#src/types.js'
import { and, desc, eq, lt, sql } from 'drizzle-orm'
import { getPostgres } from '#src/providers/db/postgres-main.js'
import { noteCounts, notes } from '#src/providers/db/postgres-main.schema.js'

const PAGE_SIZE = 20
const MAX_NOTES = 100

/**
 * Below the pool's `query_timeout`: that one only stops waiting for the answer, and would hand the
 * connection to the next request with this transaction still open.
 */
const limitLockWait = sql`set local lock_timeout = '5s'`

const noteColumns = { id: notes.id, text: notes.text, createdAt: notes.createdAt }

export async function listNotes(c: Context<HonoEnv>, userId: string, after?: number) {
  const page = await getPostgres(c)
    .select(noteColumns)
    .from(notes)
    .where(and(
      eq(notes.userId, userId),
      after
        ? lt(notes.id, after)
        : undefined,
    ))
    .orderBy(desc(notes.id))
    .limit(PAGE_SIZE)
  return {
    notes: page,
    next: page.length === PAGE_SIZE
      ? `${page.at(-1)!.id}`
      : null,
  }
}

/** The new note, or `undefined` when the user has too many. */
export async function addNote(c: Context<HonoEnv>, userId: string, text: string) {
  return await getPostgres(c).transaction(async (tx) => {
    await tx.execute(limitLockWait)
    const counted = await tx
      .insert(noteCounts)
      .values({ userId, count: 1 })
      .onConflictDoUpdate({
        target: noteCounts.userId,
        set: { count: sql`${noteCounts.count} + 1` },
        setWhere: lt(noteCounts.count, MAX_NOTES),
      })
      .returning()
    if (!counted.length)
      return undefined

    const [note] = await tx.insert(notes).values({ userId, text }).returning(noteColumns)
    return note!
  })
}

/** Whether the user had this note. */
export async function deleteNote(c: Context<HonoEnv>, userId: string, id: number) {
  return await getPostgres(c).transaction(async (tx) => {
    await tx.execute(limitLockWait)
    const deleted = await tx
      .delete(notes)
      .where(and(eq(notes.userId, userId), eq(notes.id, id)))
      .returning({ id: notes.id })
    if (!deleted.length)
      return false

    await tx
      .update(noteCounts)
      .set({ count: sql`${noteCounts.count} - 1` })
      .where(eq(noteCounts.userId, userId))
    return true
  })
}
