import type { Context } from 'hono'
import type { HonoEnv } from '#src/types.js'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import { env, isWorkerd } from 'std-env'
import { requireEnv } from '#src/helpers/env.js'

function connect(connectionString = env.POSTGRES_MAIN_URL) {
  if (!connectionString)
    requireEnv('Postgres', 'POSTGRES_NOT_CONFIGURED', ['POSTGRES_MAIN_URL'])

  const pool = new Pool({
    connectionString,
    // A Worker's pool lives for one request, and a Lambda instance serves one at a time.
    max: isWorkerd || env.AWS_LAMBDA_FUNCTION_NAME
      ? 1
      : 10,
    connectionTimeoutMillis: 5000,
    query_timeout: 10_000,
    // Lets Node exit once its server has closed.
    allowExitOnIdle: true,
  })
  // The database may close an idle connection. The pool replaces it, but without a listener Node exits.
  pool.on('error', error => console.error('Idle Postgres connection lost:', error.message))

  return drizzle(pool)
}

let shared: { db: ReturnType<typeof connect>, usedAt: number } | undefined

/** Call it in each request. It connects on the first query. */
export function getPostgres(c: Context<HonoEnv>) {
  // Workers can't share a connection between requests; Hyperdrive keeps the real ones open.
  if (isWorkerd)
    return connect(c.env.HYPERDRIVE?.connectionString)

  // Lambda freezes between requests, so an old connection may have been dropped without notice.
  if (!shared || Date.now() - shared.usedAt > 60_000) {
    shared = {
      db: connect(),
      usedAt: 0,
    }
  }
  shared.usedAt = Date.now()
  return shared.db
}
