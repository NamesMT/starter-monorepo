import process from 'node:process'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { app } from '#src/app.js'

process.env.GRAMMY_MAIN_TOKEN = '1:token'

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

  it('is not in the public API document', async () => {
    const { paths } = await (await app.request('/api/openapi/spec.json')).json() as { paths: object }

    expect(paths).toHaveProperty('/api')
    expect(paths).not.toHaveProperty('/api/dummy/grammy')
  })
})
