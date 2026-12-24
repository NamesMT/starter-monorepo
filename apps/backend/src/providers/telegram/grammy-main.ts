import type { BotFullInfo } from 'grammy/types'
import { Bot, webhookCallback } from 'grammy'
import { env } from 'std-env'

/**
 * A new bot per call. Set `GRAMMY_MAIN_BOT_INFO` in production: without it, every update first asks
 * Telegram who the bot is.
 */
export function createGrammy() {
  const missingEnvs = ['GRAMMY_MAIN_TOKEN', 'GRAMMY_MAIN_WEBHOOK_SECRET_TOKEN'].filter(key => !env[key])
  if (missingEnvs.length)
    throw new Error(`Missing required env: ${missingEnvs.join(', ')}`)

  const bot = new Bot(env.GRAMMY_MAIN_TOKEN!, {
    botInfo: env.GRAMMY_MAIN_BOT_INFO
      ? JSON.parse(env.GRAMMY_MAIN_BOT_INFO) as BotFullInfo
      : undefined,
  })
  bot.command('start', ctx => ctx.reply('Welcome! Up and running.'))

  return {
    bot,
    // Without the secret, anyone could send the webhook made-up updates.
    routeHandler: webhookCallback(bot, 'hono', { secretToken: env.GRAMMY_MAIN_WEBHOOK_SECRET_TOKEN! }),
  }
}
