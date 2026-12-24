import { cronJobs } from 'convex/server'
import { registerChatCrons } from '../chat/crons'
import { internal } from './_generated/api'

const crons = cronJobs()

crons.interval(
  'clear tasks table',
  { hours: 1 },
  internal.tasks.clearAll,
)

registerChatCrons(crons)

export default crons
