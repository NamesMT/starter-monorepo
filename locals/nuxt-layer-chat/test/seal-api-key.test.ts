import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { postChatStream } from '../app/utils/chat/chat'
import { useSealApiKey } from '../app/utils/chat/seal-api-key'

const $auth = {
  loggedIn: true,
  user: { id: 'ann' } as { id: string } | null,
  token: 'old' as string | null,
}
const $refreshAuth = vi.fn(async () => { $auth.token = 'new' })
let answer: (token: string | null) => Response
let tokens: (string | null)[]
const key = {
  owner: 'account:ann',
  provider: 'openai',
  apiKey: 'sk-1',
  remember: true,
}

beforeEach(() => {
  Object.assign($auth, {
    loggedIn: true,
    user: { id: 'ann' },
    token: 'old',
  })
  $refreshAuth.mockClear()
  tokens = []
  vi.stubGlobal('useRuntimeConfig', () => ({
    public: { convexApiUrl: 'https://convex.test' },
  }))
  vi.stubGlobal('useNuxtApp', () => ({ $auth, $refreshAuth }))
  vi.stubGlobal('getChatNickname', () => '')
  vi.stubGlobal('getLockerKey', () => undefined)
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const token = new Headers(init.headers).get('authorization')
    tokens.push(token)
    return answer(token)
  })
})
afterEach(() => vi.unstubAllGlobals())

const sealedFor = (owner: string) => Response.json({ sealedKey: `for ${owner}`, expiresAt: 1, owner })

it('refreshes an expired token rather than keep a key that anyone could use', async () => {
  answer = token => sealedFor(token === 'Bearer new'
    ? 'account'
    : 'guest')
  expect(await useSealApiKey()(key)).toMatchObject({ owner: 'account' })
  expect(tokens).toEqual(['Bearer old', 'Bearer new'])
})

it('works for an account that Convex does not know', async () => {
  answer = () => sealedFor('guest')
  expect(await useSealApiKey()(key)).toMatchObject({ owner: 'guest' })
  expect(tokens).toHaveLength(2)
})

it('says why a key is refused, and nothing when the server cannot seal', async () => {
  answer = () => Response.json({ message: 'Custom providers are turned off on this server' }, { status: 400 })
  await expect(useSealApiKey()(key)).rejects.toThrow('turned off')

  for (const status of [404, 429, 503]) {
    answer = () => new Response('', { status })
    expect(await useSealApiKey()(key)).toBeUndefined()
  }
  answer = () => { throw new TypeError('offline') }
  expect(await useSealApiKey()(key)).toBeUndefined()
})

it('never answers with a key sealed for the next person', async () => {
  answer = () => {
    $auth.user = { id: 'bob' }
    return sealedFor('account')
  }
  expect(await useSealApiKey()(key)).toBeUndefined()
  expect(await useSealApiKey()(key)).toBeUndefined()
  expect(tokens).toHaveLength(1)
})

it('sends a message again when only the token had expired', async () => {
  answer = token => new Response('', {
    status: token === 'Bearer new'
      ? 200
      : 401,
  })
  const message = { threadId: 't' as any, provider: 'openai', model: 'm' }
  expect((await postChatStream({ ...message, sealedKey: 'v1' })).response.status).toBe(200)
  expect(tokens).toEqual(['Bearer old', 'Bearer new'])

  $auth.token = 'old'
  expect((await postChatStream(message)).response.status).toBe(401)
})
