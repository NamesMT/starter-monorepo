import { type } from 'arktype'
import { describeRoute } from 'hono-openapi'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { appFactory } from '#src/helpers/factory.js'
import { logBrowserError } from '#src/helpers/log.js'
import { errorResponse } from '#src/helpers/openapi.js'
import { rateLimit } from '#src/helpers/rate-limit.js'

export const clientErrorsRoute = appFactory.createApp()
  .post(
    '',
    describeRoute({
      tags: ['Status'],
      summary: 'Report an error of the site',
      description: 'Writes one line to the server\'s log and stores nothing. The site calls it for errors that nothing caught. Public, no session needed.',
      responses: {
        204: { description: 'Logged' },
        400: errorResponse('Validation failed: a field is missing or too long.'),
      },
    }),
    rateLimit('clientErrors', { isShared: true }),
    customArktypeValidator('json', type({
      /** The stack, or without one the name and message. */
      error: '0 < string <= 4000',
      /** The pattern of its route, such as `/orders/:id()`. */
      page: 'string <= 200',
      build: 'string <= 100',
    })),
    (c) => {
      const { error, page, build } = c.req.valid('json')
      logBrowserError(c, error, { page, build })
      return c.body(null, 204)
    },
  )
