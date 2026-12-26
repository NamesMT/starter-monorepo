import { type } from 'arktype'
import { describe, expect, it, vi } from 'vitest'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { errorHandler } from '#src/helpers/error.js'
import { appFactory } from '#src/helpers/factory.js'
import { translate } from '#src/helpers/i18n.js'

describe('translate', () => {
  it('interpolates params into the translation', () => {
    expect(translate('hello-from-{x}', { x: 'the tests' })).toBe('Hello from the tests')
  })

  it('honours an explicit locale', () => {
    expect(translate('hello', {}, { locale: 'vi' })).toBe('Xin chào')
  })

  it('falls back to the key when the translation is missing', () => {
    expect(translate('missing.translation.key')).toBe('missing.translation.key')
  })
})

describe('customArktypeValidator', () => {
  const app = appFactory.createApp()
    .onError(errorHandler)
    .get('/', customArktypeValidator('query', type({ name: 'string>0' })), c => c.text(c.req.valid('query').name))

  it('hands over valid input', async () => {
    await expect((await app.request('/?name=x')).text()).resolves.toBe('x')
  })

  it('refuses other input, and names the field', async () => {
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    const res = await app.request('/')

    expect(res.status).toBe(400)
    await expect(res.json()).resolves.toMatchObject({
      message: 'Validation failed',
      detail: [
        {
          path: ['name'],
        },
      ],
    })
  })
})
