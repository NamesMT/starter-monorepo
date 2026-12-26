import { expect, it } from 'vitest'
import { getHelloMessage } from '#src/api/dummy/hello.helper.js'
import { app } from '#src/app.js'

it('greets in the default locale', async () => {
  const res = await app.request('/api/dummy/hello')

  expect(res.status).toBe(200)
  await expect(res.text()).resolves.toContain('Hello from i18n and Hono')
})

it('appends a timestamp to the message', () => {
  expect(getHelloMessage('unit tests')).toMatch(/^Hello from unit tests! - \d+$/)
})
