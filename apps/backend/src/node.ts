import { serve } from 'srvx'
import { env } from 'std-env'
import { app } from './app'

serve({
  fetch: request => app.fetch(request),
  port: +(env.PORT || 3000),
})
