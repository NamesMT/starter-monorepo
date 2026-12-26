import { Buffer } from 'node:buffer'
import { ConvexClient } from 'convex/browser'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { reactive, watch } from 'vue'

/** Lets simulated time pass, so that a slow machine changes nothing. */
const wait = () => vi.advanceTimersByTimeAsync(20)
const NO_TIME = 'AAAAAAAAAAA='

/** Two tokens of the same person: `id` tells them apart. */
function token(id: string) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const iat = Math.floor(Date.now() / 1000)
  return `${encode({ alg: 'RS256' })}.${encode({ id, iat, exp: iat + 300 })}.sig`
}

/** Convex's server, as far as signing in goes. `valid` holds the tokens it accepts. */
const server = {
  valid: new Set<string>(),
  signedInWith: undefined as string | undefined,
  attempts: 0,
  socket: undefined as FakeSocket | undefined,
  /** What happens when a query runs after the token expired. */
  rejectExpired() {
    this.socket!.reject(false)
  },
}

class FakeSocket {
  static OPEN = 1
  readyState = 1
  bufferedAmount = 0
  identity = 0
  onopen?: () => void
  onclose?: (event: { code: number, reason: string }) => void
  onmessage?: (event: { data: string }) => void

  constructor() {
    server.socket = this
    setTimeout(() => this.onopen?.())
  }

  answer(message: object) {
    setTimeout(() => this.onmessage?.({
      data: JSON.stringify(message),
    }))
  }

  reject(authUpdateAttempted: boolean) {
    server.signedInWith = undefined
    this.answer({
      type: 'AuthError',
      error: 'Token expired',
      baseVersion: this.identity - (authUpdateAttempted ? 0 : 1),
      authUpdateAttempted,
    })
  }

  send(data: string) {
    const message = JSON.parse(data)
    if (message.type !== 'Authenticate')
      return

    if (message.tokenType === 'User') {
      server.attempts++
      if (!server.valid.has(message.value))
        return this.reject(true)
    }
    server.signedInWith = message.value
    const startVersion = { querySet: 0, ts: NO_TIME, identity: message.baseVersion }
    this.identity = message.baseVersion + 1
    this.answer({
      type: 'Transition',
      startVersion,
      endVersion: { ...startVersion, identity: this.identity },
      modifications: [],
    })
  }

  close() {
    setTimeout(() => this.onclose?.({ code: 1000, reason: '' }))
  }
}

let client: ConvexClient
let auth: { loggedIn: boolean, user: { id: string } | null, token: string | null }
/** What the backend answers when asked for the auth state. Offline, nothing changes. */
let onRefresh: () => void
const refreshAuth = vi.fn(async () => onRefresh())

beforeEach(() => {
  vi.useFakeTimers()
  server.valid.clear()
  server.signedInWith = undefined
  server.attempts = 0
  refreshAuth.mockClear()
  onRefresh = () => {}
  auth = reactive({ loggedIn: false, user: null, token: null })
  client = new ConvexClient('https://example.convex.cloud', {
    webSocketConstructor: FakeSocket as unknown as typeof WebSocket,
    unsavedChangesWarning: false,
    logger: false,
  })

  vi.stubGlobal('defineNuxtPlugin', (plugin: unknown) => plugin)
  vi.stubGlobal('useRuntimeConfig', () => ({
    public: { convexUrl: 'https://example.convex.cloud' },
  }))
  vi.stubGlobal('useNuxtApp', () => ({
    $auth: auth,
    $authReady: Promise.resolve(),
    $refreshAuth: refreshAuth,
  }))
  vi.stubGlobal('inject', () => ({
    options: {},
    initClient: () => {},
    clientRef: { value: client },
  }))
  vi.stubGlobal('watch', watch)
})
afterEach(async () => {
  const closed = client.close()
  await wait()
  await closed
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function start(first: string | null) {
  auth.loggedIn = !!first
  auth.user = first
    ? { id: 'ann' }
    : null
  auth.token = first
  if (first)
    server.valid.add(first)
  const plugin = (await import('../app/plugins/initConvex')).default as unknown as { setup: (nuxtApp: unknown) => void }
  plugin.setup({
    vueApp: {
      use: () => {},
    },
  })
  await wait()
}

it('asks the backend for another token when Convex rejects an expired one', async () => {
  const [old, fresh] = [
    token('old'),
    token('fresh'),
  ]
  await start(old)
  expect(server.signedInWith).toBe(old)

  server.valid = new Set([fresh])
  onRefresh = () => { auth.token = fresh }
  server.rejectExpired()
  await wait()

  expect(server.signedInWith).toBe(fresh)
})

it('signs in to Convex again with the next token, after it gave up while offline', async () => {
  const [old, refused, fresh] = [
    token('old'),
    token('refused'),
    token('fresh'),
  ]
  await start(old)

  server.valid = new Set([fresh])
  server.rejectExpired()
  await wait()
  expect(server.signedInWith).toBeUndefined()

  // The same token is no reason to try again, and neither is one more refusal.
  const { attempts } = server
  await wait()
  expect(server.attempts).toBe(attempts)

  auth.token = refused
  await wait()
  expect(server.signedInWith).toBeUndefined()
  const afterRefusal = server.attempts
  await wait()
  expect(server.attempts).toBe(afterRefusal)

  auth.token = fresh
  await wait()
  expect(server.signedInWith).toBe(fresh)
})

it('follows signing in, without asking the backend for guests', async () => {
  await start(null)
  expect(server.attempts).toBe(0)
  expect(refreshAuth).not.toHaveBeenCalled()

  const first = token('first')
  server.valid.add(first)
  Object.assign(auth, {
    loggedIn: true,
    user: { id: 'ann' },
    token: first,
  })
  await wait()
  expect(server.signedInWith).toBe(first)
})

it('leaves the previous person\'s account when the session ended or someone else signed in', async () => {
  const [ann, bob] = [
    token('ann'),
    token('bob'),
  ]
  await start(ann)
  server.valid.add(bob)

  Object.assign(auth, {
    user: { id: 'bob' },
    token: bob,
  })
  await wait()
  expect(server.signedInWith).toBe(bob)

  Object.assign(auth, { loggedIn: false, user: null, token: null })
  await wait()
  expect(server.signedInWith).toBeUndefined()
})
