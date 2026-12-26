import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { authRefreshDelay, getSignInUrl, signOut } from '../app/utils/auth'

const API = 'https://api.test'
const navigateTo = vi.fn()
const callHook = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  navigateTo.mockReset()
  callHook.mockReset()
  vi.stubGlobal('navigateTo', navigateTo)
  vi.stubGlobal('useNuxtApp', () => ({ $apiUrl: API, callHook }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('returns to the exact view after signing in, or to the page that was asked for', () => {
  vi.stubGlobal('useRequestURL', () => new URL('https://site.test/orders?status=open&page=3#last'))
  const pathOf = (url: string) => new URL(url).searchParams.get('path')

  expect(pathOf(getSignInUrl())).toBe('/orders?status=open&page=3#last')
  expect(pathOf(getSignInUrl({ path: '/admin?tab=users' }))).toBe('/admin?tab=users')
})

it('signs out once the hook is done', async () => {
  let done = () => {}
  callHook.mockReturnValue(new Promise<void>((resolve) => { done = resolve }))
  const signingOut = signOut()

  await vi.advanceTimersByTimeAsync(100)
  expect(callHook).toHaveBeenCalledWith('auth:signOut')
  expect(navigateTo).not.toHaveBeenCalled()

  done()
  await signingOut
  expect(navigateTo).toHaveBeenCalledWith(`${API}/api/auth/logout`, { external: true })
})

it.each([
  [
    'never ends',
    () => new Promise(() => {}),
  ],
  [
    'rejects',
    () => Promise.reject(new Error('no storage')),
  ],
  [
    'throws',
    () => { throw new Error('no storage') },
  ],
])('signs out when the hook %s', async (_, hook) => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  callHook.mockImplementation(hook)

  signOut()
  await vi.advanceTimersByTimeAsync(2000)
  expect(navigateTo).toHaveBeenCalledOnce()
})

it('shares one running request, and keeps one timer however often it is asked', async () => {
  const request = vi.fn(async () => ({ configured: true, userAuth: null, tokens: null }))
  vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
  vi.stubGlobal('reactive', reactive)
  vi.stubGlobal('authRefreshDelay', authRefreshDelay)
  vi.stubGlobal('hcParse', (response: unknown) => response)
  vi.stubGlobal('useNuxtApp', () => ({
    $apiClient: {
      api: {
        auth: {
          authState: { $get: request },
        },
      },
    },
  }))
  const plugin = (await import('../app/plugins/auth')).default as unknown as { setup: () => { provide: { refreshAuth: () => Promise<void> } } }
  const { refreshAuth } = plugin.setup().provide

  await Promise.all([
    refreshAuth(),
    refreshAuth(),
  ])
  expect(request).toHaveBeenCalledTimes(1)

  await refreshAuth()
  expect(request).toHaveBeenCalledTimes(2)
  expect(vi.getTimerCount()).toBe(1)

  await vi.advanceTimersByTimeAsync(15 * 60_000)
  expect(request).toHaveBeenCalledTimes(3)
})
