import type { HonoWithConvex } from 'convex-helpers/server/hono'
import type { ActionCtx } from '../../convex/_generated/server'
import { chatApp } from './chat'
import { chatErrorHandler } from './errors'

export function registerChatRoutes(app: HonoWithConvex<ActionCtx>) {
  // Without this, every throw becomes a bare 500 and the client cannot tell a bad request
  // from an outage.
  app.onError(chatErrorHandler)
  app.route('/api/chat', chatApp)
}
