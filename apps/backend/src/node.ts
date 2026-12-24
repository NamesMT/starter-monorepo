import { resolve } from 'node:path'
import { serve } from 'srvx'
import { env } from 'std-env'
import { app } from './app'
import { serveFrontend } from './frontend'

// From `dist/server`. Without a built frontend there, only the API answers.
const frontend = await serveFrontend(resolve(import.meta.dirname, '../../../frontend/.output/public'))

serve({
  fetch: request => frontend(request, () => app.fetch(request)),
  port: +(env.PORT || 3000),
})
