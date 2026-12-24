import { ConvexHttpClient } from 'convex/browser'
import { env } from 'std-env'
import { requireEnv } from '#src/helpers/env.js'

/** A new client per call: it holds credentials and a mutation queue, so requests must not share one. */
export function createConvexClient() {
  requireEnv('Convex', 'CONVEX_NOT_CONFIGURED', ['CONVEX_URL'])

  return new ConvexHttpClient(env.CONVEX_URL!)
}
