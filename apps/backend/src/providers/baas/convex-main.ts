import { ConvexHttpClient } from 'convex/browser'
import { env } from 'std-env'

/** A new client per call: it holds credentials and a mutation queue, so requests must not share one. */
export function createConvexClient() {
  if (!env.CONVEX_URL)
    throw new Error('CONVEX_URL is not set')

  return new ConvexHttpClient(env.CONVEX_URL)
}
