import type { AgentsSettings } from '@local/common/src/chat'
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

beforeEach(() => disk.clear())
afterEach(() => vi.useRealTimers())

it('stores a key only when it is to be remembered', async () => {
  const tab = await openTab()
  await tab.saveApiKey('guest', 'openai', { apiKey: KEY, remember: true })
  expect(stored()).toContain(KEY)

  await tab.saveApiKey('guest', 'openai', { apiKey: 'sk-only-for-now-1', remember: false })
  expect(tab.keysOf('guest').openai!.apiKey).toBe('sk-only-for-now-1')
  expect(stored()).not.toContain('sk-')

  const reloaded = await openTab()
  expect(reloaded.keysOf('guest')).toEqual({})
})

it('keeps the keys of each account and of guests apart', async () => {
  const tab = await openTab()
  const ann = tab.keyOwner('ann')
  await tab.saveApiKey(ann, 'openai', { apiKey: KEY, remember: true })
  expect(tab.keysOf(tab.keyOwner(undefined))).toEqual({})
  expect(tab.keysOf(tab.keyOwner('bob'))).toEqual({})
  // An account id is not ours to choose.
  expect(tab.keyOwner('guest')).not.toBe(tab.keyOwner(undefined))

  await tab.saveApiKey('guest', 'openai', { apiKey: 'guest-0123456789', remember: true })
  await tab.removeApiKeys(ann)
  expect(stored()).not.toContain(KEY)
  expect(stored()).toContain('guest-0123456789')
})

it('forgets a key in time: a guest\'s after 7 days, an account\'s after 90', async () => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })
  const tab = await openTab()
  await tab.saveApiKey('guest', 'openai', { apiKey: 'guest-0123456789', remember: true })
  await tab.saveApiKey('account:ann', 'openai', { apiKey: KEY, remember: true })

  vi.setSystemTime(Date.now() + 7 * DAY)
  await tab.loadApiKeys()
  expect(stored()).not.toContain('guest-0123456789')
  expect(stored()).toContain(KEY)

  vi.setSystemTime(Date.now() + 83 * DAY)
  await tab.loadApiKeys()
  expect(stored()).not.toContain(KEY)
})

it('removes a key from other open tabs, which cannot bring it back', async () => {
  const other = await openTab()
  const tab = await openTab()
  await other.saveApiKey('guest', 'openai', { apiKey: KEY, remember: false })
  await other.saveApiKey('guest', 'groq', { apiKey: 'groq-0123456789', remember: true })
  await settle()
  expect(Object.keys(tab.keysOf('guest'))).toEqual(['groq'])

  await tab.removeApiKeys('guest')
  await settle()
  expect(other.keysOf('guest')).toEqual({})

  await other.saveApiKey('guest', 'google', { apiKey: 'google-0123456789', remember: true })
  expect(stored()).not.toMatch(/sk-|groq-/)
})

it('uses a custom provider\'s key only for the address it was entered for', async () => {
  const tab = await openTab()
  await tab.saveApiKey('guest', 'custom:a', { apiKey: KEY, custom, remember: true })
  const use = (other: Partial<typeof custom> | Record<string, string>) => tab.usableKey(tab.keysOf('guest'), 'custom:a', {
    ...custom,
    ...other,
  } as any)

  expect(use({})?.apiKey).toBe(KEY)
  expect(use({ baseURL: 'https://api.x.com/v1/' })?.apiKey).toBe(KEY)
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
