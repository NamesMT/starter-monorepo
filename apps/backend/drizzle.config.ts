import { env } from 'node:process'
import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/providers/db/postgres-main.schema.ts',
  out: './migrations/postgres-main',
  dbCredentials: { url: env.POSTGRES_MAIN_URL ?? '' },
})
