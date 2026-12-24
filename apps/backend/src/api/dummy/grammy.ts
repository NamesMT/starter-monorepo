import { type } from 'arktype'
import { describeRoute } from 'hono-openapi'
import { env } from 'std-env'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { appFactory } from '#src/helpers/factory.js'
import { createGrammy } from '#src/providers/telegram/grammy-main.js'

export const dummyGrammyRoute = appFactory.createApp()
  /**
   * Webhook route
   */
  .post(
    '',
    // Machine-only: Telegram calls this webhook, not API clients. Hidden from the public spec.
    describeRoute({ hide: true }),
    async (c) => {
      const { routeHandler } = createGrammy()

      return routeHandler(c)
    },
  )

  /**
   * Sample route to send a message
   */
  .put(
    '',
    // Dev-only sample that sends real Telegram messages. Hidden from the public spec.
    describeRoute({ hide: true }),
    customArktypeValidator('json', type({
      'message': 'object',
      'chatId': 'number | string',
      'apiKey?': 'string',
    })),
    async (c) => {
      const { message, apiKey, chatId } = c.req.valid('json')

      if (!env.DUMMY_GRAMMY_API_KEY || apiKey !== env.DUMMY_GRAMMY_API_KEY)
        return c.text('Unauthorized', 401)

      const { bot } = createGrammy()

      await bot.api.sendMessage(
        chatId,
        `Message from dummyGrammy:
${jsonBlockQuote(JSON.stringify(message, null, 2))}
`,
        { parse_mode: 'MarkdownV2' },
      )

      return c.text('OK')
    },
  )

function jsonBlockQuote(str: string) {
  return `\`\`\`json\n${str}\n\`\`\``
}
