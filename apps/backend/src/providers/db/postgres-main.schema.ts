import { index, integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core'

// After a change: `pnpm -F=backend db:generate`, and commit the migration it writes.
export const notes = pgTable('notes', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  userId: text('user_id').notNull(),
  text: text().notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index().on(table.userId, table.id),
])

/** How many notes each user has. Changing it locks the user's row, which makes their limit exact. */
export const noteCounts = pgTable('note_counts', {
  userId: text('user_id').primaryKey(),
  count: integer().notNull(),
})
