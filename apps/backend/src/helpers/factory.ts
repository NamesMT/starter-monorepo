import type { HonoEnv } from '#src/types.js'
import { createFactory } from 'hono/factory'

export const appFactory = createFactory<HonoEnv>()
