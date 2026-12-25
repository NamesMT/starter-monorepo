/// <reference types="vite/client" />
import rateLimiter from '@convex-dev/rate-limiter/test'
import { convexTest } from 'convex-test'
import schema from '../convex/schema'

/**
 * An empty Convex in memory, for one test.
 *
 * Kept out of `convex/`, where Convex would deploy it.
 */
export function createConvexTest() {
  const t = convexTest(schema, import.meta.glob(['../convex/**/*.*s', '!../convex/**/*.test.ts']))
  rateLimiter.register(t)
  return t
}
