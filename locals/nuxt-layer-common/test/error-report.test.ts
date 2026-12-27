import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { describeUncaughtError } from '../app/utils/error-report'

function errorWith(stack: string, message = 'x is undefined') {
  return Object.assign(new TypeError(message), { stack })
}

describe('describeUncaughtError', () => {
  it('has the message and the stack once, in every browser\'s form', () => {
    const chrome = 'TypeError: x is undefined\n    at a (https://site.test/a.js:1:2)'
    expect(describeUncaughtError(errorWith(chrome))).toBe(chrome)
    expect(describeUncaughtError(errorWith('a@https://site.test/a.js:1:2'))).toBe('TypeError: x is undefined\na@https://site.test/a.js:1:2')
    expect(describeUncaughtError(errorWith(''))).toBe('TypeError: x is undefined')
    expect(describeUncaughtError(errorWith('x'.repeat(9000)))).toHaveLength(4000)
  })

  it.each([
    ['no error', undefined],
    ['text, which can be anything', 'something'],
    [
      'a request that failed',
      new TypeError('Failed to fetch'),
    ],
    [
      'a file of an older version',
      new TypeError('Failed to fetch dynamically imported module: https://site.test/a.js'),
    ],
    [
      'an aborted request',
      new DOMException('Aborted', 'AbortError'),
    ],
    [
      'a missing page',
      Object.assign(new Error('Page not found'), { statusCode: 404 }),
    ],
    [
      'a browser extension',
      errorWith('TypeError: x is undefined\n    at chrome-extension://abc/a.js:1:2'),
    ],
    [
      'an API without an answer',
      Object.assign(new Error('Unavailable'), { statusCode: 503 }),
    ],
  ])('leaves out %s', (_name, error) => {
    expect(describeUncaughtError(error)).toBeUndefined()
  })
})

describe('the plugin', () => {
  const post = vi.fn(async (_input: object, _options: object) => {})
  const listeners: Record<string, (event: object) => void> = {}
  const hooks: Record<string, (error: unknown) => void> = {}

  beforeEach(() => {
    vi.resetModules()
    post.mockClear()
    vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
    vi.stubGlobal('describeUncaughtError', describeUncaughtError)
    vi.stubGlobal('useRuntimeConfig', () => ({
      app: { buildId: 'b1' },
    }))
    vi.stubGlobal('useRouter', () => ({
      onError: (listener: (error: unknown) => void) => { hooks.router = listener },
      currentRoute: {
        value: {
          path: '/chat/secret',
          matched: [
            { path: '/chat/:all(.*)*' },
          ],
        },
      },
    }))
    vi.stubGlobal('window', {
      addEventListener: (name: string, listener: (event: object) => void) => { listeners[name] = listener },
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  async function start(reportErrors: boolean) {
    vi.stubGlobal('useAppConfig', () => ({ reportErrors }))
    const { default: plugin } = await import('../app/plugins/reportErrors.client') as any
    plugin.setup({
      hook: (name: string, listener: (error: unknown) => void) => { hooks[name] = listener },
      $apiClient: {
        api: {
          clientErrors: { $post: post },
        },
      },
    })
  }

  it('reports each error once, with the route\'s pattern instead of its address', async () => {
    await start(true)
    const error = errorWith('TypeError: x is undefined\n    at a')
    hooks['vue:error']!(error)
    listeners.unhandledrejection!({ reason: error })
    listeners.error!({ error: null })

    expect(post).toHaveBeenCalledExactlyOnceWith({
      json: { error: error.stack, page: '/chat/:all(.*)*', build: 'b1' },
    }, {
      init: { credentials: 'omit', keepalive: true },
    })
  })

  it('reports what fails on the way to another page', async () => {
    await start(true)
    hooks.router!(errorWith('TypeError: x is undefined\n    at middleware'))
    expect(post).toHaveBeenCalledOnce()
  })

  it('stops after a few, and is not hurt by a report that fails', async () => {
    await start(true)
    post.mockRejectedValue(new Error('offline'))
    for (let i = 0; i < 20; i++) {
      listeners.error!({
        error: errorWith('', `error ${i}`),
      })
    }
    expect(post).toHaveBeenCalledTimes(5)
  })

  it('does nothing when it is turned off', async () => {
    for (const name of Object.keys(listeners))
      delete listeners[name]
    await start(false)
    expect(listeners).toEqual({})
  })
})
