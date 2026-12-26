import type { AgentsSettings } from '@local/common/src/chat'
import type { SealApiKey } from '../app/utils/chat/seal-api-key'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

/** What the browser stores, for all tabs. */
const disk = vi.hoisted(() => new Map<string, any>())
vi.mock('idb-keyval', () => ({
  get: async (key: string) => structuredClone(disk.get(key)),
  update: async (key: string, edit: (value: any) => any) => { disk.set(key, structuredClone(edit(structuredClone(disk.get(key))))) },
}))

const DAY = 24 * 60 * 60 * 1000
const KEY = 'sk-0123456789abcd'
const custom = { type: 'openai', baseURL: 'https://api.x.com' } as const

/** Its own copy of the module, like another tab has. */
async function openTab() {
  vi.resetModules()
  const tab = await import('../app/utils/chat/api-keys')
  await tab.separateOldKeys()
  await tab.loadApiKeys()
  return tab
}
/** What the server answers. */
const answerSealed: SealApiKey = async ({ owner, apiKey, remember }) => ({
  sealedKey: `sealed(${apiKey.slice(0, 5)})`,
  expiresAt: Date.now() + (!remember
    ? 1
    : (owner === 'guest'
        ? 7
        : 90)) * DAY,
  owner: 'guest',
})
const seal = vi.fn<SealApiKey>()
const stored = () => JSON.stringify([...disk])
const settle = () => new Promise(resolve => setTimeout(resolve, 30))

function writeOldSettings() {
  disk.set('chat/agentsSettings', {
    selectedAgent: 'openai/m',
    providers: {
      'openai': {
        enabled: true,
        apiKey: ` ${KEY} `,
        models: {
          m: { enabled: true },
        },
      },
      'groq': { enabled: false, apiKey: '', models: {} },
      'custom:a': {
        enabled: true,
        apiKey: 'custom-0123456789',
        models: {},
        custom,
      },
    },
  })
}

beforeEach(() => {
  disk.clear()
  localStorage.clear()
  seal.mockReset()
  seal.mockImplementation(answerSealed)
})
afterEach(() => vi.useRealTimers())

it('stores a key only sealed, and only when it is to be remembered', async () => {
  const tab = await openTab()
  await tab.saveApiKey('guest', 'openai', { apiKey: KEY, remember: true }, seal)
  expect(stored()).toContain('sealed(sk-01)')
  expect(stored()).not.toContain(KEY)

  await tab.saveApiKey('guest', 'openai', { apiKey: 'sk-only-for-now-1', remember: false }, seal)
  expect(tab.keysOf('guest').openai).toEqual({ sealedKey: 'sealed(sk-on)', last4: 'ow-1' })
  expect(stored()).not.toContain('sealed')

  const reloaded = await openTab()
  expect(reloaded.keysOf('guest')).toEqual({})
})

it('keeps the keys of each account and of guests apart', async () => {
  const tab = await openTab()
  const ann = tab.keyOwner('ann')
  await tab.saveApiKey(ann, 'openai', { apiKey: KEY, remember: true }, seal)
  expect(tab.keysOf(tab.keyOwner(undefined))).toEqual({})
  expect(tab.keysOf(tab.keyOwner('bob'))).toEqual({})
  // An account id is not ours to choose.
  expect(tab.keyOwner('guest')).not.toBe(tab.keyOwner(undefined))

  await tab.saveApiKey('guest', 'openai', { apiKey: 'guest-0123456789', remember: true }, seal)
  await tab.removeApiKeys(ann)
  expect(stored()).not.toContain('sealed(sk-01)')
  expect(stored()).toContain('sealed(guest)')
})

it('forgets a key in time: a guest\'s after 7 days, an account\'s after 90', async () => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })
  const tab = await openTab()
  await tab.saveApiKey('guest', 'openai', { apiKey: 'guest-0123456789', remember: true }, seal)
  await tab.saveApiKey('account:ann', 'openai', { apiKey: KEY, remember: true }, seal)

  vi.setSystemTime(Date.now() + 7 * DAY)
  await tab.loadApiKeys()
  expect(stored()).not.toContain('sealed(guest)')
  expect(stored()).toContain('sealed(sk-01)')

  vi.setSystemTime(Date.now() + 83 * DAY)
  await tab.loadApiKeys()
  expect(stored()).not.toContain('sealed')
})

it('removes a key from other open tabs, which cannot bring it back', async () => {
  const other = await openTab()
  const tab = await openTab()
  await other.saveApiKey('guest', 'openai', { apiKey: KEY, remember: false }, seal)
  await other.saveApiKey('guest', 'groq', { apiKey: 'groq-0123456789', remember: true }, seal)
  await settle()
  expect(Object.keys(tab.keysOf('guest'))).toEqual(['groq'])

  await tab.removeApiKeys('guest')
  await settle()
  expect(other.keysOf('guest')).toEqual({})

  await other.saveApiKey('guest', 'google', { apiKey: 'google-0123456789', remember: true }, seal)
  expect(stored()).toContain('sealed(googl)')
  expect(stored()).not.toMatch(/sk-|groq/)
})

it('uses a custom provider\'s key only for the address it was entered for', async () => {
  const tab = await openTab()
  await tab.saveApiKey('guest', 'custom:a', { apiKey: KEY, custom, remember: true }, seal)
  const use = (other: Partial<typeof custom> | Record<string, string>) => tab.usableKey(tab.keysOf('guest'), 'custom:a', {
    ...custom,
    ...other,
  } as any)

  expect(use({})?.sealedKey).toBe('sealed(sk-01)')
  expect(use({ baseURL: 'https://api.x.com/v1/' })?.sealedKey).toBe('sealed(sk-01)')
  for (const other of [
    { baseURL: 'https://evil.test' },
    { baseURL: 'https://api.x.com/other/v1' },
    { baseURL: '' },
    { type: 'anthropic' },
  ])
    expect(use(other), JSON.stringify(other)).toBeUndefined()
})

it('takes the keys out of the old settings, for their owner to claim', async () => {
  writeOldSettings()
  const tab = await openTab()

  expect(JSON.stringify(disk.get('chat/agentsSettings'))).not.toMatch(/apiKey|0123456789/)
  expect(disk.get('chat/agentsSettings').providers).toEqual({
    'openai': {
      enabled: true,
      models: {
        m: { enabled: true },
      },
    },
    'groq': { enabled: false, models: {} },
    'custom:a': {
      enabled: true,
      needsKey: true,
      models: {},
      custom,
    },
  })
  expect(Object.keys(tab.unclaimedKeys.value)).toEqual(['openai', 'custom:a'])
  expect(tab.keysOf('guest')).toEqual({})
  expect(await tab.hasApiKeys('account:ann')).toBe(true)

  await tab.claimApiKeys('account:ann', ['custom:a'])
  expect(stored()).not.toContain(KEY)
  expect(tab.usableKey(tab.keysOf('account:ann'), 'custom:a', custom)?.apiKey).toBe('custom-0123456789')
  expect(tab.unclaimedKeys.value).toEqual({})
})

it('takes them out again when an old tab writes them back, without asking twice', async () => {
  writeOldSettings()
  const tab = await openTab()
  await tab.claimApiKeys('guest', ['openai', 'custom:a'])

  writeOldSettings()
  await tab.separateOldKeys()
  expect(JSON.stringify(disk.get('chat/agentsSettings'))).not.toContain('0123456789')
  expect(tab.unclaimedKeys.value).toEqual({})
})

it('never has a key in what a tab writes to the settings', async () => {
  const { withoutApiKeys } = await openTab()
  writeOldSettings()
  expect(JSON.stringify(withoutApiKeys(disk.get('chat/agentsSettings') as AgentsSettings))).not.toMatch(/apiKey|0123456789/)
})

it('keeps a key that the server cannot seal in the open page only, and one from before as it is', async () => {
  writeOldSettings()
  const tab = await openTab()
  await tab.claimApiKeys('guest', ['openai'])
  seal.mockResolvedValue(undefined)

  await tab.sealStoredKeys('guest', disk.get('chat/agentsSettings'), seal)
  expect(tab.keysOf('guest').openai!.apiKey).toBe(KEY)
  expect(stored()).toContain(KEY)

  expect(await tab.saveApiKey('guest', 'groq', { apiKey: 'groq-0123456789', remember: true }, seal)).toBe('page')
  expect(tab.keysOf('guest').groq!.apiKey).toBe('groq-0123456789')
  expect(stored()).not.toContain('groq-0')
})

it('seals the keys from before, except one that the server refuses', async () => {
  writeOldSettings()
  const tab = await openTab()
  await tab.claimApiKeys('guest', ['openai', 'custom:a'])
  seal.mockRejectedValueOnce(new Error('refused'))

  await tab.sealStoredKeys('guest', disk.get('chat/agentsSettings'), seal)
  expect(tab.keysOf('guest').openai!.apiKey).toBe(KEY)
  expect(tab.keysOf('guest')['custom:a']).toMatchObject({ sealedKey: 'sealed(custo)', last4: '6789' })
  expect(stored()).not.toContain('custom-0123456789')
  expect(seal).toHaveBeenLastCalledWith(expect.objectContaining({ owner: 'guest', custom, remember: true }))
})

it('does not save a key that is removed, also in another tab, while the server seals it', async () => {
  const tab = await openTab()
  const other = await openTab()
  for (const remove of [
    () => tab.removeApiKeys('guest', 'openai'),
    () => other.removeApiKeys('guest'),
  ]) {
    let answer = () => {}
    seal.mockImplementationOnce(() => new Promise((resolve) => {
      answer = () => resolve({ sealedKey: 'late', expiresAt: Date.now() + DAY, owner: 'guest' })
    }))
    const saving = tab.saveApiKey('guest', 'openai', { apiKey: KEY, remember: true }, seal)
    await tab.saveApiKey('guest', 'groq', { apiKey: 'groq-0123456789', remember: true }, seal)
    await remove()
    await settle()
    answer()
    expect(await saving).toBeUndefined()
    expect(stored()).not.toContain('late')
  }
})

it('replaces a key also in a tab that had one for its page only', async () => {
  const tab = await openTab()
  const other = await openTab()
  await other.saveApiKey('guest', 'openai', { apiKey: 'old-0123456789', remember: false }, seal)
  await tab.saveApiKey('guest', 'openai', { apiKey: KEY, remember: true }, seal)
  await settle()
  expect(other.keysOf('guest').openai!.sealedKey).toBe('sealed(sk-01)')
})

it('keeps a newer key that is still being saved when another tab saves one', async () => {
  const tab = await openTab()
  const other = await openTab()
  const slow: SealApiKey = async (request) => {
    await new Promise(resolve => setTimeout(resolve, 60))
    return await answerSealed(request)
  }
  const saving = tab.saveApiKey('guest', 'openai', { apiKey: 'right-0123456789', remember: true }, slow)
  await other.saveApiKey('guest', 'openai', { apiKey: 'wrong-0123456789', remember: true }, seal)
  expect(await saving).toBe('saved')
  expect(tab.keysOf('guest').openai!.sealedKey).toBe('sealed(right)')
})

it('works without storage, for the open page', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const tab = await openTab()
  vi.spyOn(disk, 'set').mockImplementation(() => { throw new Error('blocked') })
  for (const remember of [true, false]) {
    expect(await tab.saveApiKey('guest', 'openai', { apiKey: KEY, remember }, seal)).toBe('page')
    expect(tab.keysOf('guest').openai!.sealedKey).toBe('sealed(sk-01)')
  }
  vi.restoreAllMocks()
})

it('does not use a key past its date in a tab that stays open', async () => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })
  const tab = await openTab()
  await tab.saveApiKey('guest', 'openai', { apiKey: KEY, remember: true }, seal)
  expect(tab.usableKey(tab.keysOf('guest'), 'openai', undefined)).toBeDefined()
  vi.setSystemTime(Date.now() + 7 * DAY)
  expect(tab.usableKey(tab.keysOf('guest'), 'openai', undefined)).toBeUndefined()
})

it('does not take someone for a guest who was signed in here, while the API cannot tell', async () => {
  const { currentKeyOwner, rememberSignedIn } = await openTab()
  const unknown = { known: false, user: null }
  expect(currentKeyOwner(unknown)).toBeUndefined()
  rememberSignedIn(true)
  expect(currentKeyOwner(unknown)).toBeUndefined()
  expect(currentKeyOwner({
    known: true,
    user: { id: 'ann' },
  })).toBe('account:ann')
  expect(currentKeyOwner({ known: true, user: null })).toBe('guest')
  rememberSignedIn(false)
  expect(currentKeyOwner(unknown)).toBe('guest')
})

it.each(['the same tab', 'another tab'])('keeps the newer of two keys when the older one takes longer or shorter, in %s', async (where) => {
  const tab = await openTab()
  const other = where === 'another tab'
    ? await openTab()
    : tab
  for (const [first, second] of [
    [40, 10],
    [10, 40],
  ]) {
    const after = (ms: number): SealApiKey => async (request) => {
      await new Promise(resolve => setTimeout(resolve, ms))
      return await answerSealed(request)
    }
    const old = tab.saveApiKey('guest', 'openai', { apiKey: 'wrong-0123456789', remember: true }, after(first!))
    // Tabs don't know in which order the other one began.
    if (where === 'another tab')
      await old
    const answers = [
      await other.saveApiKey('guest', 'openai', { apiKey: 'right-0123456789', remember: true }, after(second!)),
      await old,
    ]
    await settle()
    expect(answers[0]).toBe('saved')
    expect(tab.keysOf('guest').openai!.sealedKey).toBe('sealed(right)')
  }
})
