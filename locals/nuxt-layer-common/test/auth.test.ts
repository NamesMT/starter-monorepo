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
  callHook.mockImplementation(name => name === 'auth:signOut' && new Promise<void>((resolve) => { done = resolve }))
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
  callHook.mockImplementation(name => name === 'auth:signOut' && hook())

  signOut()
  await vi.advanceTimersByTimeAsync(2000)
  expect(navigateTo).toHaveBeenCalledOnce()
})

it('lets a layer ask first, for as long as it takes, and stays signed in when that is cancelled', async () => {
  let answer = (_isCancelled: boolean) => {}
  callHook.mockImplementation((name, event) => name === 'auth:beforeSignOut' && new Promise<void>((resolve) => {
    answer = (isCancelled) => {
      event.isCancelled = isCancelled
      resolve()
    }
  }))

  const cancelled = signOut()
  signOut()
  expect(callHook).toHaveBeenCalledOnce()
  await vi.advanceTimersByTimeAsync(60_000)
  answer(true)
  await cancelled
  expect(callHook).not.toHaveBeenCalledWith('auth:signOut')
  expect(navigateTo).not.toHaveBeenCalled()

  const confirmed = signOut()
  answer(false)
  await confirmed
  expect(navigateTo).toHaveBeenCalledOnce()
})

it('signs out when the question fails', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  callHook.mockImplementation((name) => {
    if (name === 'auth:beforeSignOut')
      throw new Error('no dialog')
  })
  await signOut()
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
