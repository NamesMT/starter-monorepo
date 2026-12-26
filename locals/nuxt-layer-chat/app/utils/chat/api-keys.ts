import type { AgentsSettings, CommonProviderAgentsSettings, CustomProvider } from '@local/common/src/chat'
import { parseProviderBaseUrl } from '@local/common/src/chat'
import { get, update } from 'idb-keyval'
import { computed, shallowRef } from 'vue'

/**
 * The users' own API keys, apart from the settings: tabs write those as a whole, so an old tab would
 * bring a removed key back. Here every change is one step on what is stored.
 */

const RECORD = 'chat/apiKeys'
const SETTINGS = 'chat/agentsSettings'
const DAY = 24 * 60 * 60 * 1000

export interface SavedKey {
  apiKey: string
  /** To recognize it by. Only of a key long enough to stay secret. */
  last4?: string
  /** Not set on a key that is kept until the page is reloaded. */
  expiresAt?: number
  /** Where the key of a custom provider may go, see {@link keyDestination}. */
  destination?: string
}
export type ProviderKeys = Record<string, SavedKey>

/** Keys from before they had an owner. They wait here until someone says that they are theirs. */
const UNCLAIMED = 'unclaimed'
const GUEST = 'guest'

export function keyOwner(accountId: string | undefined) {
  return accountId
    ? `account:${accountId}`
    : GUEST
}

export function keyLifetime(owner: string) {
  return (owner === GUEST
    ? 7
    : 90) * DAY
}

/** The address and wire format that a custom provider's key was entered for. */
export function keyDestination(custom: CustomProvider | undefined) {
  return custom && `${custom.type} ${parseProviderBaseUrl(custom)}`
}

const stored = shallowRef<Record<string, ProviderKeys>>({})
/** Gone with the page. */
const temporary = shallowRef<Record<string, ProviderKeys>>({})

export const unclaimedKeys = computed(() => stored.value[UNCLAIMED] ?? {})

export function keysOf(owner: string): ProviderKeys {
  return {
    ...stored.value[owner],
    ...temporary.value[owner],
  }
}

/** The key to call this provider with, if there is one for where it now points to. */
export function usableKey(keys: ProviderKeys, provider: string, custom: CustomProvider | undefined) {
  const key = Object.hasOwn(keys, provider)
    ? keys[provider]
    : undefined
  return key && key.destination === keyDestination(custom)
    ? key
    : undefined
}

function withoutExpired(record: Record<string, ProviderKeys>) {
  const now = Date.now()
  return Object.fromEntries(Object.entries(record).map(([owner, keys]) => [
    owner,
    Object.fromEntries(Object.entries(keys).filter(([, key]) => !key.expiresAt || key.expiresAt > now)),
  ]))
}

let channel: BroadcastChannel | undefined

/** Reads the stored keys, and again when another tab changes them. */
export async function loadApiKeys() {
  if (!channel) {
    channel = new BroadcastChannel(RECORD)
    channel.addEventListener('message', ({ data }) => {
      if (data?.forgotten)
        forgetTemporary(data.forgotten)
      loadApiKeys().catch(console.error)
    })
  }
  await change(() => {})
}

async function change(edit: (record: Record<string, ProviderKeys>) => void) {
  let changed: Record<string, ProviderKeys> = {}
  await update<Record<string, ProviderKeys>>(RECORD, (record) => {
    changed = withoutExpired(record ?? {})
    edit(changed)
    return changed
  })
  stored.value = changed
}

function forgetTemporary({ owner, provider }: { owner: string, provider?: string }) {
  const { [owner]: keys, ...others } = temporary.value
  const { [provider ?? '']: _, ...rest } = keys ?? {}
  temporary.value = provider
    ? { ...others, [owner]: rest }
    : others
}

/** Keeps a key for its owner, `remember`: also after the page is gone. */
export async function saveApiKey(owner: string, provider: string, { apiKey, custom, remember }: { apiKey: string, custom?: CustomProvider, remember: boolean }) {
  const key: SavedKey = {
    apiKey,
    last4: apiKey.length >= 12
      ? apiKey.slice(-4)
      : undefined,
    destination: keyDestination(custom),
  }
  if (!remember) {
    await removeApiKeys(owner, provider)
    temporary.value = {
      ...temporary.value,
      [owner]: { ...temporary.value[owner], [provider]: key },
    }
    return
  }

  await change((record) => {
    record[owner] = {
      ...record[owner],
      [provider]: { ...key, expiresAt: Date.now() + keyLifetime(owner) },
    }
  })
  forgetTemporary({ owner, provider })
  channel?.postMessage({})
}

/** Removes one key of an owner or all, in every tab. */
export async function removeApiKeys(owner: string, provider?: string) {
  const forgotten = { owner, provider }
  forgetTemporary(forgotten)
  await change((record) => {
    if (provider)
      delete record[owner]?.[provider]
    else
      delete record[owner]
  })
  channel?.postMessage({ forgotten })
}

/** Gives the chosen unclaimed keys to an owner and deletes the others. */
export async function claimApiKeys(owner: string, providers: string[]) {
  await change((record) => {
    const { [UNCLAIMED]: unclaimed = {} } = record
    const claimed = Object.entries(unclaimed)
      .filter(([provider]) => providers.includes(provider))
      .map(([provider, key]) => [
        provider,
        { ...key, expiresAt: Date.now() + keyLifetime(owner) },
      ])
    // What the owner entered since then is newer.
    record[owner] = {
      ...Object.fromEntries(claimed),
      ...record[owner],
    }
    delete record[UNCLAIMED]
  })
  channel?.postMessage({})
}

export async function removeUnclaimedKeys() {
  await removeApiKeys(UNCLAIMED)
}

/** Whether signing out leaves keys behind that someone else could use. */
export async function hasApiKeys(owner: string) {
  await separateOldKeys()
  await loadApiKeys()
  return Object.keys({
    ...keysOf(owner),
    ...unclaimedKeys.value,
  }).length > 0
}

type OldSettings = CommonProviderAgentsSettings & { apiKey?: string }

/** The settings as they may be stored: without the keys that older versions had in them. */
export function withoutApiKeys(settings: AgentsSettings): AgentsSettings {
  return {
    ...settings,
    providers: Object.fromEntries(Object.entries(settings.providers).map(([provider, { apiKey, ...setting }]: [string, OldSettings]) => [
      provider,
      setting.custom && apiKey?.trim()
        ? { ...setting, needsKey: true }
        : setting,
    ])),
  }
}

/** Moves the keys that an older version, maybe still open in another tab, wrote to the settings. */
export async function separateOldKeys() {
  const settings = await get<AgentsSettings>(SETTINGS)
  const old = Object.entries(settings?.providers ?? {} as Record<string, OldSettings>)
    .filter(([, setting]) => 'apiKey' in setting) as [string, OldSettings][]
  if (!old.length)
    return

  // First the copy: nothing is lost if the browser closes in between.
  await change((record) => {
    const known = new Set(Object.values(record).flatMap(keys => Object.values(keys).map(key => key.apiKey)))
    for (const [provider, { apiKey: text, custom }] of old) {
      const apiKey = text?.trim()
      if (!apiKey || known.has(apiKey))
        continue
      record[UNCLAIMED] = {
        ...record[UNCLAIMED],
        [provider]: {
          apiKey,
          last4: apiKey.length >= 12
            ? apiKey.slice(-4)
            : undefined,
          destination: keyDestination(custom),
        },
      }
    }
  })
  await update<AgentsSettings>(SETTINGS, current => current && withoutApiKeys(current) as any)
  channel?.postMessage({})
}
