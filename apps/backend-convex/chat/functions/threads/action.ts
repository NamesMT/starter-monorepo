import { createOpenRouter } from '@openrouter/ai-sdk-provider'
import { generateText } from 'ai'
import { v } from 'convex/values'
import { internal } from '../../../convex/_generated/api'
import { action } from '../../../convex/_generated/server'
import { providerFetch, withCleanErrors } from '../../utils/provider-call'
import { rateLimiter } from '../../utils/rate-limiter'

/** Names a new thread after its first message, which `create` stored as the title. */
export const generateTitle = action({
  args: {
    threadId: v.id('threads'),
    lockerKey: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    // Without the key the thread keeps its initial title.
    const apiKey = process.env.OPENROUTER_API_KEY
    if (!apiKey)
      return

    // Spends the deployment's own OpenRouter key, so the access check must run first: only a
    // thread the caller can prove access to reaches the model call.
    const thread = await ctx.runQuery(internal.threads.getForWriting, { threadId: args.threadId, lockerKey: args.lockerKey })
    if (thread.isRenamed)
      return

    const userIdentity = await ctx.auth.getUserIdentity()
    await rateLimiter.limit(ctx, 'generateTitle', { key: userIdentity?.subject ?? args.lockerKey, throws: true })
    await rateLimiter.limit(ctx, 'generateTitleGlobal', { throws: true })

    // Title generation is a nice-to-have: a provider failure must not surface as an
    // uncaught action error, the thread simply keeps its initial title.
    const { text } = await generateText({
      model: withCleanErrors(createOpenRouter({ apiKey, fetch: providerFetch })('openrouter/free'), apiKey),
      instructions: `You are a helpful assistant, generating concise, informative, and clear titles for a given context, keep the generated title under 40 characters, do not use any quotes and markdown syntax.`,
      prompt: `Generate a new title for this thread, infer the language from the thread's detail, here is the structured thread detail: \nTitle: "${thread.title}"`,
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
