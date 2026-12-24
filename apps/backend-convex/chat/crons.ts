import type { Crons } from 'convex/server'
import { internal } from '../convex/_generated/api'

export function registerChatCrons(crons: Crons) {
  // Read when deploying, so a change needs a new deploy.
  if (process.env.DEMO_RESET === 'true') {
    // Children first, a few minutes apart: a wipe that runs concurrently can orphan a message whose
    // thread is already gone, which then throws "Thread not found" forever.
    crons.daily(
      'clear messages table',
      { hourUTC: 0, minuteUTC: 0 },
      internal.messages.clearAll,
    )

    crons.daily(
      'clear threads table',
      { hourUTC: 0, minuteUTC: 5 },
      internal.threads.clearAll,
    )
  }

  crons.interval(
    'resolve stuck stream messages',
    { minutes: 10 },
    internal.messages.resolveStuckStreamMessages,
  )

  // Deleting a message leaves its files. After the wipe above, so that theirs are found the same day.
  crons.daily(
    'clear orphaned attachments',
    { hourUTC: 0, minuteUTC: 30 },
    internal.messages.clearOrphanedAttachments,
    {},
  )
}
