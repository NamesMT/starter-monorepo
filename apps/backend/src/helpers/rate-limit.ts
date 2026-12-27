import type { Context } from 'hono'
import type { HonoEnv } from '#src/types.js'
import { DetailedError } from '@namesmt/utils'
import { describeRoute } from 'hono-openapi'
import { isWorkerd } from 'std-env'
import { appFactory } from './factory.js'
import { errorResponse } from './openapi.js'

/** The same as `ratelimits` in wrangler.jsonc. */
const LIMIT = 60
const PERIOD_SECONDS = 60

/** Requests of the running period, by key. */
const counts = new Map<string, number>()
let periodEnd = 0

/** Counts in this process only: each server, Lambda instance or Worker isolate allows the limit anew. */
function countHere(key: string) {
  const now = Date.now()
  if (now >= periodEnd) {
    counts.clear()
    periodEnd = now + PERIOD_SECONDS * 1000
  }

  const count = (counts.get(key) ?? 0) + 1
  counts.set(key, count)
  return {
    success: count <= LIMIT,
    retryAfter: Math.ceil((periodEnd - now) / 1000),
  }
}

/**
 * Who is asking: the user of the sealed session, or else the address, but only on Cloudflare, which
 * sets this header itself. Elsewhere the sender can write any address into any header, and the
 * connection's own may be a proxy's, which would make all guests share one limit.
 */
function callerOf(c: Context<HonoEnv>) {
  const userId = c.get('backend-auth').data.userAuth?.id
  if (userId)
    return `user:${userId}`

  const address = isWorkerd && c.req.header('cf-connecting-ip')
  // One IPv6 connection has at least a /64 of addresses.
  return address
    ? `ip:${address.split('::')[0]!.split(':').slice(0, 4).join(':')}`
    : undefined
}

/**
 * Limits how often one caller may use the routes that share this `name`. Use it after `checkAuth()`.
 * Guests are only limited on Cloudflare, see `callerOf`. With `isShared`, all guests elsewhere share one
 * limit: for routes that nobody misses when others use it up.
 */
export function rateLimit(name: string, { isShared = false } = {}) {
  const middleware = appFactory.createMiddleware(async (c, next) => {
    const caller = callerOf(c) ?? (isShared
      ? 'guests'
      : undefined)
    if (caller) {
      const key = `${name}:${caller}`
      const { success, retryAfter } = c.env?.RATE_LIMITER
        // It does not say when its period ends.
        ? {
            ...await c.env.RATE_LIMITER.limit({ key }),
            retryAfter: PERIOD_SECONDS,
          }
        : countHere(key)

      if (!success) {
        c.header('Retry-After', `${retryAfter}`)
        throw new DetailedError('Too many requests, try again later', { statusCode: 429, code: 'RATE_LIMITED' })
      }
    }

    await next()
  })

  return Object.assign(middleware, describeRoute({
    responses: {
      429: {
        ...errorResponse('Too many requests from you (`RATE_LIMITED`).'),
        headers: {
          'Retry-After': {
            description: 'After how many seconds to try again.',
            schema: { type: 'integer' },
          },
        },
      },
    },
  }))
}
