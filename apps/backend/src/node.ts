import { resolve } from 'node:path'
import { serve } from 'srvx'
import { env } from 'std-env'
import { app } from './app'
import { serveFrontend } from './frontend'

// From `dist/server`. Without a built frontend there, only the API answers.
const frontend = await serveFrontend(resolve(import.meta.dirname, '../../../frontend/.output/public'))

// Rejects when it cannot listen: `.server/current.mjs` deletes old versions only after this.
await serve({
  fetch: request => frontend(request, () => app.fetch(request)),
  port: +(env.PORT || 3000),
}).ready()
