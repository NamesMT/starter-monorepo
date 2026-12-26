import { MINUTE, RateLimiter } from '@convex-dev/rate-limiter'
import { components } from '../../convex/_generated/api'

/**
 * Every limit of the chat.
 *
 * A guest is told apart by the key of a thread, and threads are free to create, so for guests the
 * per-caller limits only keep things fair. What bounds the cost are the limits all callers share
 * (`*Global`, `createThreadAsGuest`): lower them where the deployment is public.
 */
export const rateLimiter = new RateLimiter(components.rateLimiter, {
  aiChat: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 3,
  },
  aiChatGlobal: {
    kind: 'fixed window',
    rate: 120,
    period: MINUTE,
    capacity: 120,
  },
  sealKey: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 10,
  },
  // High, as one guest could otherwise keep all others from saving a key.
  sealKeyAsGuest: {
    kind: 'fixed window',
    rate: 600,
    period: MINUTE,
    capacity: 600,
  },
  generateTitle: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 3,
  },
  generateTitleGlobal: {
    kind: 'fixed window',
    rate: 60,
    period: MINUTE,
    capacity: 60,
  },
  createThread: {
    kind: 'token bucket',
    rate: 20,
    period: MINUTE,
    capacity: 10,
  },
  createThreadAsGuest: {
    kind: 'token bucket',
    rate: 60,
    period: MINUTE,
    capacity: 30,
  },
  branchThread: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 3,
  },
  // One per file, so a message with the most files fits several times.
  generateUploadUrl: {
    kind: 'token bucket',
    rate: 20,
    period: MINUTE,
    capacity: 15,
  },
  generateUploadUrlGlobal: {
    kind: 'fixed window',
    rate: 120,
    period: MINUTE,
    capacity: 120,
  },
})
