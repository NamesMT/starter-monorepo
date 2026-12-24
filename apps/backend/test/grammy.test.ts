import process from 'node:process'
import { beforeEach, describe, expect, it, vi } from 'vitest'

process.env.FRONTEND_URL ||= 'https://127.0.0.1:3300'
process.env.COOKIE_STATE_SECRET = crypto.randomUUID()
process.env.AUTH_COOKIE_SECRET = crypto.randomUUID()
process.env.GRAMMY_MAIN_TOKEN = '1:token'

const { app } = await import('#src/app.js')

describe('telegram routes without their secrets', () => {
  beforeEach(() => {
    delete process.env.DUMMY_GRAMMY_API_KEY
    delete process.env.GRAMMY_MAIN_WEBHOOK_SECRET_TOKEN
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  function send(method: string, body: unknown) {
    return app.request('/api/dummy/grammy', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }

  it('sends no message', async () => {
    expect((await send('PUT', { message: {}, chatId: 1 })).status).toBe(401)
  })

  it('accepts no update', async () => {
    expect((await send('POST', { update_id: 1 })).status).toBe(503)
  })
})
