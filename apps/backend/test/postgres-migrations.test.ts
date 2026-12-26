import { readdir, readFile } from 'node:fs/promises'
import { generateDrizzleJson } from 'drizzle-kit/api'
import { expect, it } from 'vitest'
import * as schema from '#src/providers/db/postgres-main.schema.js'

// Compared directly, because `drizzle-kit generate` succeeds without a terminal when it wants to ask about a rename.
it('has a migration for every change of the schema', async () => {
  const meta = new URL('../migrations/postgres-main/meta/', import.meta.url)
  const latest = (await readdir(meta)).filter(name => name.endsWith('_snapshot.json')).sort().at(-1)!
  const snapshot = JSON.parse(await readFile(new URL(latest, meta), 'utf8'))

  expect(generateDrizzleJson(schema, snapshot.prevId), 'Run `pnpm -F=backend db:generate`')
    .toEqual({
      ...snapshot,
      id: expect.any(String),
    })
})
