import { localeCodes } from '@local/locales/src/index'
import { describe, expect, it, vi } from 'vitest'
import { app } from '#src/app.js'

const greet = (query: string) => app.request(`/api/dummy/greet?${query}`)

describe('/api/dummy/greet', () => {
  it('greets in the requested locale', async () => {
    await expect((await greet('name=World')).text()).resolves.toBe('Hello World!')
    await expect((await greet('name=World&locale=vi')).text()).resolves.toBe('Xin chào World!')
  })

  it('accepts every locale from the shared list, not just the first two', async () => {
    for (const locale of localeCodes) {
      const res = await greet(`name=World&locale=${encodeURIComponent(locale)}`)

      expect(res.status, `${locale} should be accepted`).toBe(200)
      await expect(res.text()).resolves.toMatch(/^.+ World!$/)
    }
  })

  it('refuses an unknown locale and a missing name', async () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {})

    expect((await greet('name=World&locale=xx')).status).toBe(400)
    expect((await greet('')).status).toBe(400)
  })
})
