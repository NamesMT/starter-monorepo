import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getSignInUrl } from '../app/utils/auth'

const SITE = 'https://app.example.com'
const PREVIEW = 'https://preview.example.dev'

const request = vi.fn(async (_url: string | URL | Request) => new Response('{}'))

beforeEach(() => {
  request.mockClear()
  vi.stubGlobal('fetch', request)
  vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
  vi.stubGlobal('useAppConfig', () => ({ enableProxy: 'auto' }))
  vi.stubGlobal('useRequestURL', () => new URL(`${PREVIEW}/orders?page=2`))
})
afterEach(() => { vi.unstubAllGlobals() })

/** Where the built site, opened at `PREVIEW`, calls the API and signs in. */
async function open({ frontendUrl = SITE, backendUrl = SITE, isClient = true }) {
  vi.stubGlobal('isClient', isClient)
  vi.stubGlobal('useRuntimeConfig', () => ({
    app: { baseURL: '/' },
    public: { frontendUrl, backendUrl },
  }))
  const plugin = (await import('../app/plugins/rpcApi')).default as unknown as { setup: () => Promise<{ provide: any }> }
  const { $apiClient, $apiUrl } = await plugin.setup().then(({ provide }) => ({
    $apiClient: provide.apiClient,
    $apiUrl: provide.apiUrl,
  }))
  vi.stubGlobal('useNuxtApp', () => ({ $apiUrl }))

  await $apiClient.api.auth.authState.$get()
  return [
    String(request.mock.calls[0]![0]),
    getSignInUrl().split('?')[0],
  ]
}

it.each([
  ['one address', {}],
  [
    'one address, written differently',
    { frontendUrl: `${SITE}/` },
  ],
])('stays at the address the site was opened at: %s', async (_, addresses) => {
  expect(await open(addresses)).toEqual([
    `${PREVIEW}/api/auth/authState`,
    `${PREVIEW}/api/auth/login`,
  ])
})

it.each([
  [
    'the API is elsewhere',
    { backendUrl: 'https://api.example.com' },
  ],
  [
    'the site\'s address is not set',
    { frontendUrl: '' },
  ],
  [
    'the page is prerendered',
    { isClient: false },
  ],
])('uses the API\'s own address when %s', async (_, options: Parameters<typeof open>[0]) => {
  const api = options.backendUrl ?? SITE
  expect(await open(options)).toEqual([
    `${api}/api/auth/authState`,
    `${api}/api/auth/login`,
  ])
})
