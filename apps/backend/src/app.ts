import { DetailedError } from '@namesmt/utils'
import { createCookieState } from 'hono-cookie-state'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { requestId } from 'hono/request-id'
import { secureHeaders } from 'hono/secure-headers'
import { isWorkerd } from 'std-env'
import { errorHandler } from '#src/helpers/error.js'
import { appFactory } from '#src/helpers/factory.js'
import { requestLog } from '#src/helpers/log.js'
import { siteOrigin } from '#src/helpers/site.js'
import { apiApp } from './api/$'
import { setupOpenAPI } from './openAPI'
import { reportPartialWorkOSConfig } from './providers/auth/workos-main'

function cookieSecret(name: 'COOKIE_STATE_SECRET' | 'AUTH_COOKIE_SECRET') {
  return (bindings: Record<string, string | undefined>) => {
    const secret = bindings[name]
    if (typeof secret !== 'string' || secret.length < 32 || bindings.COOKIE_STATE_SECRET === bindings.AUTH_COOKIE_SECRET)
      throw new DetailedError('Invalid session configuration', { statusCode: 500, code: 'SESSION_NOT_CONFIGURED' })
    return secret
  }
}

reportPartialWorkOSConfig()

export const app = appFactory.createApp()
  // Register global not found handler
  .notFound((c) => {
    if (c.req.path.startsWith('/api'))
      return c.text('four-o-four', 404)

    // Not the page: a browser would try to run it as a script, and may cache it.
    if (c.req.path.startsWith('/_nuxt/'))
      return c.text('four-o-four', 404, { 'Cache-Control': 'no-store' })

    // `404.html`, see `not_found_handling` in `wrangler.jsonc`.
    if (isWorkerd)
      return c.env.ASSETS.fetch(c.req.raw)

    return c.text('four-o-four', 404)
  })

  // Register global error handler
  .onError(errorHandler)

  // Names each request in the log and in its answer, as `X-Request-Id`
  .use(requestId())
  .use(requestLog)

  // CORS middleware
  .use(cors({
    origin: siteOrigin ?? [],
    credentials: true,
    exposeHeaders: ['X-Request-Id'],
  }))

  // Answers depend on cookies, which a CDN in front may leave out of its cache key
  .use('/api/*', async (c, next) => {
    await next()
    if (!c.res.headers.has('Cache-Control'))
      c.header('Cache-Control', 'private, no-store')
  })

  // The Node server has no limit of its own. Room for the 4 MB of the storage sample and its form.
  .use('/api/*', bodyLimit({ maxSize: 5_000_000 }))

  // HSTS is left to the domain's owner: Hono's default also covers all subdomains
  .use('/api/*', secureHeaders({ strictTransportSecurity: false }))

  // Main cookie session for general use, for the API only: pages must load without the secrets
  .use('/api/*', createCookieState({
    key: 'session',
    secret: cookieSecret('COOKIE_STATE_SECRET'),
    cookieOptions: {
      maxAge: 90 * 60, // 90 mins
      sameSite: 'Lax',
      secure: true,
      path: '/',
      httpOnly: true,
    },
  }))
  // Auth-related cookie session
  .use('/api/*', createCookieState({
    key: 'backend-auth',
    secret: cookieSecret('AUTH_COOKIE_SECRET'),
    cookieOptions: {
      maxAge: 90 * 60, // 90 mins
      sameSite: 'Lax',
      secure: true,
      path: '/',
      httpOnly: true,
    },
  }))

  // Register API routes
  .route('/api', apiApp)

export default app

// Setup OpenAPI stuff
setupOpenAPI(app)
