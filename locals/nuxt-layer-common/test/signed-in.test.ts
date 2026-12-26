import type { Router } from 'vue-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { authRefreshDelay, getSignInUrl } from '../app/utils/auth'

const TARGET = '/orders?page=3#last'
const signedOut = { configured: true, userAuth: null, tokens: null }
const signedIn = {
  configured: true,
  userAuth: { id: 'ann' },
  tokens: { accessToken: 'token' },
}

/** The API's answer to who is signed in. */
let answer: () => Promise<unknown>
const later = (ms: number, value: unknown) => () => new Promise(resolve => setTimeout(resolve, ms, value))

let router: Router
/** Opens the site, which asks the API at once. */
let start: () => Promise<void>
let errors: { status: number, data: unknown }[]
const navigateTo = vi.fn((_url: string, _options: object) => false)

beforeEach(async () => {
  vi.useFakeTimers()
  navigateTo.mockClear()
  errors = []

  vi.stubGlobal('document', {
    addEventListener: () => {},
  })
  vi.stubGlobal('isClient', true)
  vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
  vi.stubGlobal('defineNuxtRouteMiddleware', (middleware: unknown) => middleware)
  vi.stubGlobal('reactive', reactive)
  vi.stubGlobal('authRefreshDelay', authRefreshDelay)
  vi.stubGlobal('hcParse', (response: unknown) => response)
  vi.stubGlobal('createError', (error: object) => Object.assign(new Error('page error'), error))
  vi.stubGlobal('getSignInUrl', getSignInUrl)
  vi.stubGlobal('navigateTo', navigateTo)
  vi.stubGlobal('useRequestURL', () => new URL('https://site.test/'))

  const authApi = {
    authState: {
      $get: () => answer(),
    },
  }
  const nuxtApp: Record<string, unknown> = {
    $apiUrl: 'https://api.test',
    $apiClient: {
      api: { auth: authApi },
    },
    isHydrating: false,
  }
  vi.stubGlobal('useNuxtApp', () => nuxtApp)
  vi.stubGlobal('useRouter', () => router)

  start = async () => {
    const auth = (await import('../app/plugins/auth')).default as unknown as { setup: () => { provide: Record<string, unknown> } }
    const signedInOnly = (await import('../app/middleware/signed-in')).default as any
    const { provide } = auth.setup()
    Object.assign(nuxtApp, { $auth: provide.auth, $refreshAuth: provide.refreshAuth })

    const component = {
      render: () => null,
    }
    router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component },
        { path: '/other', component },
        { path: '/orders', component, beforeEnter: signedInOnly },
      ],
    })
    router.onError(error => errors.push(error))
    await router.push('/')
  }
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** Goes to the page and returns what is known after `ms`. */
async function visit(path = TARGET, ms = 0) {
  router.push(path).catch(() => {})
  await vi.advanceTimersByTimeAsync(ms)
  return router.currentRoute.value.fullPath
}

it('lets signed-in people in', async () => {
  answer = async () => signedIn
  await start()

  expect(await visit()).toBe(TARGET)
  expect(navigateTo).not.toHaveBeenCalled()
})

it('sends signed-out people to sign in, and back to the exact page', async () => {
  answer = async () => signedOut
  await start()

  expect(await visit()).toBe('/')
  const [url, options] = navigateTo.mock.lastCall!
  expect(new URL(url).searchParams.get('path')).toBe(TARGET)
  expect(options).toMatchObject({ external: true })
  expect(errors).toEqual([])
})

it.each([
  ['signed in', signedIn, TARGET, 0],
  ['signed out', signedOut, '/', 1],
])('waits for a slow answer: %s', async (_, value, page, signIns) => {
  answer = later(6000, value)
  await start()

  expect(await visit(TARGET, 5000)).toBe('/')
  expect(navigateTo).not.toHaveBeenCalled()
  expect(errors).toEqual([])

  await vi.advanceTimersByTimeAsync(1500)
  expect(router.currentRoute.value.fullPath).toBe(page)
  expect(navigateTo).toHaveBeenCalledTimes(signIns)
})

it.each([
  [
    'fails',
    () => Promise.reject(new Error('offline')),
  ],
  [
    'never answers',
    () => new Promise(() => {}),
  ],
])('offers to try again, not to sign in, when the API %s', async (_, outage) => {
  answer = outage
  await start()

  expect(await visit(TARGET, 11_000)).toBe('/')
  expect(errors).toMatchObject([
    {
      status: 503,
      data: { retryPath: TARGET },
    },
  ])
  expect(navigateTo).not.toHaveBeenCalled()
})

it('asks again after an earlier failure', async () => {
  answer = () => Promise.reject(new Error('offline'))
  await start()
  await vi.advanceTimersByTimeAsync(10)

  answer = async () => signedIn
  expect(await visit()).toBe(TARGET)
})

it('keeps the last answer when a later one fails', async () => {
  answer = async () => signedIn
  await start()
  await vi.advanceTimersByTimeAsync(10)

  answer = () => Promise.reject(new Error('offline'))
  await vi.advanceTimersByTimeAsync(20 * 60_000)
  expect(await visit()).toBe(TARGET)
})

it('says so when the site has no sign-in', async () => {
  answer = async () => ({ ...signedOut, configured: false })
  await start()

  await visit()
  expect(errors).toMatchObject([
    {
      status: 503,
      data: { textKey: 'signInNotConfigured' },
    },
  ])
  expect(navigateTo).not.toHaveBeenCalled()
})

it('does not go round in circles after a cancelled sign-in', async () => {
  answer = async () => signedOut
  await start()

  await visit('/orders?page=3&signIn=failed#last')
  expect(errors).toMatchObject([
    {
      status: 401,
      data: { textKey: 'signInFailed', retryPath: TARGET },
    },
  ])
  expect(navigateTo).not.toHaveBeenCalled()
})

it('leaves people alone who went elsewhere meanwhile', async () => {
  answer = later(5000, signedOut)
  await start()

  await visit(TARGET, 1000)
  await visit('/other', 10_000)
  expect(router.currentRoute.value.fullPath).toBe('/other')
  expect(navigateTo).not.toHaveBeenCalled()
  expect(errors).toEqual([])
})

it('does nothing on the server', async () => {
  answer = async () => signedOut
  await start()

  vi.stubGlobal('isServer', true)
  expect(await visit()).toBe(TARGET)
})
