import { createCookieState } from 'hono-cookie-state'
import { cors } from 'hono/cors'
import { logger as loggerMiddleware } from 'hono/logger'
import { env, isWorkerd } from 'std-env'
import { errorHandler } from '#src/helpers/error.js'
import { appFactory, triggerFactory } from '#src/helpers/factory.js'
import { apiApp } from './api/$'
import { setupOpenAPI } from './openAPI'
import { providersInit } from './providers'
import { reportPartialWorkOSConfig } from './providers/auth/workos-main'

function cookieSecret(name: 'COOKIE_STATE_SECRET' | 'AUTH_COOKIE_SECRET') {
  return (bindings: Record<string, string | undefined>) => {
    const secret = bindings[name]
    if (typeof secret !== 'string' || secret.length < 32 || bindings.COOKIE_STATE_SECRET === bindings.AUTH_COOKIE_SECRET)
      throw new Error('Invalid session configuration')
    return secret
  }
}

reportPartialWorkOSConfig()

export const app = appFactory.createApp()
  // Initialize providers
  .use(providersInit)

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

  // Request logging middleware
  .use(loggerMiddleware())

  // Register trigger routes, after the logging middleware but before the request-based middlewares
  .route('/', triggerFactory.honoApp)

  // CORS middleware
  .use(cors({
    origin: [env.FRONTEND_URL!],
    credentials: true,
  }))

  // Main cookie session for general use
  .use(createCookieState({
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
  .use(createCookieState({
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
