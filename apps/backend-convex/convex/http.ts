import type { HonoWithConvex } from 'convex-helpers/server/hono'
import type { ActionCtx } from './_generated/server'
import { HttpRouterWithHono } from 'convex-helpers/server/hono'
import { Hono } from 'hono'
import { registerChatRoutes } from '../chat/http'

const app: HonoWithConvex<ActionCtx> = new Hono()
registerChatRoutes(app)

export default new HttpRouterWithHono(app)
