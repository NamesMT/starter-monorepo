import type { Context } from 'hono'
import type { HonoEnv } from '#src/types.js'
import { and, desc, eq, lt } from 'drizzle-orm'
import { getPostgres } from '#src/providers/db/postgres-main.js'
import { notes } from '#src/providers/db/postgres-main.schema.js'

const PAGE_SIZE = 20
const MAX_NOTES = 100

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
  const db = getPostgres(c)
  // Requests at the same moment can go a few over. That is fine for a limit on storage.
  if (await db.$count(notes, eq(notes.userId, userId)) >= MAX_NOTES)
    return undefined

  const [note] = await db.insert(notes).values({ userId, text }).returning(noteColumns)
  return note!
}

/** Whether the user had this note. */
export async function deleteNote(c: Context<HonoEnv>, userId: string, id: number) {
  const deleted = await getPostgres(c)
    .delete(notes)
    .where(and(eq(notes.userId, userId), eq(notes.id, id)))
    .returning({ id: notes.id })
  return deleted.length > 0
}
