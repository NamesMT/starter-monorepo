import type { KeyUse } from './sealed-key'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openApiKey, sealApiKey } from './sealed-key'

const DAY = 24 * 60 * 60 * 1000
const KEY = 'sk-0123456789abcd'
const secret = (byte: number) => btoa(String.fromCharCode(byte).repeat(32))
const ann = { tokenIdentifier: 'issuer|ann', subject: 'ann', issuer: 'issuer' }
const bob = { tokenIdentifier: 'issuer|bob', subject: 'bob', issuer: 'issuer' }
const custom = { type: 'openai', baseURL: 'https://api.x.com/team-a/v1' } as const

const account: KeyUse = { userIdentity: ann, provider: 'openai' }
const guest: KeyUse = { userIdentity: null, provider: 'openai' }
const own: KeyUse = { userIdentity: ann, provider: 'custom:a', custom }

beforeEach(() => {
  vi.stubEnv('CHAT_KEY_SECRET', secret(7))
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it.each([
  ['an account', account],
  ['a guest', guest],
  ['a custom provider', own],
])('opens what it sealed for %s, and never seals the same way twice', async (_, use) => {
  const { sealedKey } = await sealApiKey(KEY, use, true)
  expect(await openApiKey(sealedKey, use)).toBe(KEY)
  expect(atob(sealedKey.split('.')[3]!.replaceAll('-', '+').replaceAll('_', '/'))).not.toContain(KEY)
  expect((await sealApiKey(KEY, use, true)).sealedKey).not.toBe(sealedKey)
})

describe('a sealed key is refused', () => {
  const refused = /can no longer be used/

  it.each<[string, KeyUse, KeyUse]>([
    [
      'another account',
      account,
      { ...account, userIdentity: bob },
    ],
    ['an account, when it is a guest\'s', guest, account],
    [
      'another provider',
      account,
      { ...account, provider: 'groq' },
    ],
    [
      'another custom provider',
      own,
      { ...own, provider: 'custom:b' },
    ],
    [
      'another host',
      own,
      {
        ...own,
        custom: { ...custom, baseURL: 'https://evil.test/team-a/v1' },
      },
    ],
    [
      'another path',
      own,
      {
        ...own,
        custom: { ...custom, baseURL: 'https://api.x.com/team-b/v1' },
      },
    ],
    [
      'another type',
      own,
      {
        ...own,
        custom: { ...custom, type: 'anthropic' },
      },
    ],
    [
      'no address',
      own,
      { ...own, custom: undefined },
    ],
  ])('for %s', async (_, sealedFor, use) => {
    const { sealedKey } = await sealApiKey(KEY, sealedFor, true)
    await expect(openApiKey(sealedKey, use)).rejects.toMatchObject({
      data: {
        msg: expect.stringMatching(refused),
      },
    })
  })

  it('for a guest who changes the owner written on it', async () => {
    const { sealedKey } = await sealApiKey(KEY, account, true)
    await expect(openApiKey(sealedKey, guest)).rejects.toMatchObject({
      data: { status: 401 },
    })
    await expect(openApiKey(sealedKey.replace('account', 'guest'), guest)).rejects.toMatchObject({
      data: { status: 400 },
    })
  })

  it('when any part of it changed', async () => {
    const { sealedKey } = await sealApiKey(KEY, account, true)
    const parts = sealedKey.split('.')
    const changed = [0, 2, 3].map(index => parts.map((part, at) => at === index
      ? (part.startsWith('A')
          ? 'B'
          : 'A') + part.slice(1)
      : part).join('.'))
    for (const broken of [
      ...changed,
      '',
      'v1',
      'v1.account',
      'v1.account.!.!',
      KEY,
    ]) {
      await expect(openApiKey(broken, account), broken).rejects.toMatchObject({
        data: { status: 400 },
      })
    }
  })

  it('after the secret was changed', async () => {
    const { sealedKey } = await sealApiKey(KEY, account, true)
    vi.stubEnv('CHAT_KEY_SECRET', secret(8))
    await expect(openApiKey(sealedKey, account)).rejects.toMatchObject({
      data: { status: 400 },
    })
  })
})

it.each([
  ['an account\'s', account, true, 90],
  ['a guest\'s', guest, true, 7],
  [
    'one for the open page',
    account,
    false,
    1,
  ],
])('expires: %s', async (_, use, remember, days) => {
  vi.useFakeTimers({
    toFake: ['Date'],
  })
  const start = Date.now()
  const { sealedKey, expiresAt } = await sealApiKey(KEY, use, remember)
  expect(expiresAt).toBe(start + days * DAY)

  vi.setSystemTime(expiresAt - 1)
  expect(await openApiKey(sealedKey, use)).toBe(KEY)
  vi.setSystemTime(expiresAt)
  await expect(openApiKey(sealedKey, use)).rejects.toMatchObject({
    data: { status: 400 },
  })
})

it.each([
  undefined,
  '',
  'short',
  btoa('x'.repeat(16)),
  '***',
])('is unavailable, not broken, with the secret %j', async (value) => {
  const { sealedKey } = await sealApiKey(KEY, account, true)
  vi.stubEnv('CHAT_KEY_SECRET', value)
  await expect(sealApiKey(KEY, account, true)).rejects.toMatchObject({
    data: { status: 503 },
  })
  await expect(openApiKey(sealedKey, account)).rejects.toMatchObject({
    data: { status: 503 },
  })
})
