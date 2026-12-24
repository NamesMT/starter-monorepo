import RateLimiter, { MINUTE } from '@convex-dev/rate-limiter'
import { getMessageText, simpleMessagesToString } from '@local/common/src/chat'
import { openrouter } from '@openrouter/ai-sdk-provider'
import { generateText } from 'ai'
import { v } from 'convex/values'
import { api, components, internal } from '../../../convex/_generated/api'
import { action } from '../../../convex/_generated/server'

const rateLimiter = new RateLimiter(components.rateLimiter, {
  generateTitle: {
    kind: 'token bucket',
    rate: 10,
    period: MINUTE,
    capacity: 3,
  },
})

export const generateTitle = action({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userIdentity = await ctx.auth.getUserIdentity()

    await rateLimiter.limit(ctx, 'generateTitle', { key: userIdentity?.subject ?? args.lockerKey, throws: true })

    // Spends the deployment's own OpenRouter key, so the access check must run first: only a
    // thread the caller can prove access to reaches the model call.
    const thread = await ctx.runQuery(api.threads.get, { threadId: args.threadId, lockerKey: args.lockerKey })

    const messages = await ctx.runQuery(api.messages.listByThread, { threadId: args.threadId, lockerKey: args.lockerKey })

    // Title generation is a nice-to-have: a provider failure must not surface as an
    // uncaught action error, the thread simply keeps its initial title.
    const { text } = await generateText({
      model: openrouter('openrouter/free'),
      instructions: `You are a helpful assistant, generating concise, informative, and clear titles for a given context, keep the generated title under 40 characters, do not use any quotes and markdown syntax.`,
      prompt: `Generate a new title for this thread, infer the language from the thread's detail, here is the structured thread detail: \n${[
        `Title: "${thread.title}"`,
        ...(messages.length
          ? [`Messages:\n${await simpleMessagesToString(messages.map(m => ({
              id: m._id,
              role: m.role,
              content: getMessageText(m.parts),
            })))}`]
          : []),
      ].join('\n')}`,
    }).catch((error) => {
      console.error('[threads] failed to generate a title:', error)
      return { text: '' }
    })

    if (!text.trim())
      return

    await ctx.runMutation(internal.threads.updateThreadInfo, {
      title: text.trim(),
      threadId: args.threadId,
    })
  },
})
