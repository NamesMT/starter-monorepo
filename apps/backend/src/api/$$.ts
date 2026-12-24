import { type } from 'arktype'
import { describeRoute, resolver } from 'hono-openapi'
import { appFactory } from '#src/helpers/factory.js'

export const apiRoute = appFactory.createApp()
  .get(
    '',
    describeRoute({
      tags: ['Status'],
      summary: 'Check API health',
      description: 'Returns the plain-text body `OK` as a liveness check for the `/api` prefix. Public, no session needed: the handler reads no input and touches no stored data. It never contacts WorkOS and does not refresh the session.',
      responses: {
        200: {
          description: 'Service is up',
          content: {
            'text/plain': {
              schema: resolver(type('string')),
            },
          },
        },
      },
    }),
    async c => c.text('OK'),
  )
