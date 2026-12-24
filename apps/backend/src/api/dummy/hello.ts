import { type } from 'arktype'
import { describeRoute, resolver } from 'hono-openapi'
import { env } from 'std-env'
import { appFactory } from '#src/helpers/factory.js'
import { getHelloMessage } from './hello.helper'

export const dummyHelloRoute = appFactory.createApp()
  .get(
    '',
    describeRoute({
      summary: 'Greet from the i18n sample route',
      description: 'Returns a localized greeting followed by the current epoch milliseconds, e.g. `Hello from i18n and Hono (+ Convex detected)! - 1793091753118`. The message reads the `hello-from-{x}` key in the default locale — there is no `locale` parameter — and mentions Convex only when `CONVEX_URL` is set. Public, no session needed. The output changes on every call because of the timestamp; Convex itself is never contacted.',
      responses: {
        200: {
          description: 'The greeting line',
          content: {
            'text/plain': {
              schema: resolver(type('string')),
            },
          },
        },
      },
    }),
    c => c.text(getHelloMessage(`i18n and Hono${env.CONVEX_URL ? ' (+ Convex detected)' : ''}`)),
  )
