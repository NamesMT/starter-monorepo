import type { AgentsSettings, CommonProviderAgentsSettings, CustomProvider } from '@local/common/src/chat'
import type { SealApiKey } from './seal-api-key'
import { parseProviderBaseUrl } from '@local/common/src/chat'
import { get, update } from 'idb-keyval'
import { computed, shallowRef } from 'vue'

/**
 * The users' own API keys, encrypted by the server ("sealed"), so that nothing in the browser can read them.
 *
 * Apart from the settings: tabs write those as a whole, so an old tab would bring a removed key back.
 * Here every change is one step on what is stored.
 */

const RECORD = 'chat/apiKeys'
const SETTINGS = 'chat/agentsSettings'
const DAY = 24 * 60 * 60 * 1000

export interface SavedKey {
  sealedKey?: string
  /** A key that is not sealed: from an older version, or because the server could not. */
  apiKey?: string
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

const WAS_SIGNED_IN = 'chat/wasSignedIn'

/** To be called when the API says who is signed in, for {@link currentKeyOwner}. */
export function rememberSignedIn(isSignedIn: boolean) {
  localStorage.setItem(WAS_SIGNED_IN, String(isSignedIn))
}

/**
 * Whose keys to use, or `undefined` while an account cannot be told from a guest: a key it saved now
 * would be left to the next person.
 */
export function currentKeyOwner({ known, user }: { known: boolean, user: { id: string } | null }) {
  return !known && !user && localStorage.getItem(WAS_SIGNED_IN) !== 'false'
    ? undefined
    : keyOwner(user?.id)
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

export function keysOf(owner: string | undefined): ProviderKeys {
  return !owner
    ? {}
    : {
        ...stored.value[owner],
        ...temporary.value[owner],
      }
}

/** The key to call this provider with, if there is one for where it now points to. */
export function usableKey(keys: ProviderKeys, provider: string, custom: CustomProvider | undefined) {
  const key = Object.hasOwn(keys, provider)
    ? keys[provider]
    : undefined
  return key && key.destination === keyDestination(custom) && !(key.expiresAt! <= Date.now())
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

/** Keys on their way to be saved, oldest first. Removing one meanwhile must win, and so must a newer one. */
const pending = new Set<{ owner: string, provider: string, order: number, isRemoved: boolean }>()
let saves = 0
let channel: BroadcastChannel | undefined

/** Reads the stored keys, and again when another tab changes them. */
export async function loadApiKeys() {
  if (!channel) {
    channel = new BroadcastChannel(RECORD)
    channel.addEventListener('message', ({ data }) => {
      if (data?.forgotten)
        cancelPending(data.forgotten)
      if (data?.forgotten ?? data?.replaced)
        forgetTemporary(data.forgotten ?? data.replaced)
      loadApiKeys().catch(console.error)
    })
    // Some may have expired since the tab was left.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible')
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

/** `before`: only what began before that save. */
function cancelPending({ owner, provider }: { owner: string, provider?: string }, before = Infinity) {
  for (const save of pending)
    save.isRemoved ||= save.owner === owner && (!provider || save.provider === provider) && save.order < before
}

function forgetTemporary({ owner, provider }: { owner: string, provider?: string }) {
  const { [owner]: keys, ...others } = temporary.value
  const { [provider ?? '']: _, ...rest } = keys ?? {}
  temporary.value = provider
    ? { ...others, [owner]: rest }
    : others
}

function last4Of(apiKey: string) {
  return apiKey.length >= 12
    ? apiKey.slice(-4)
    : undefined
}

/**
 * Keeps a key for its owner, `remember`: also after the page is gone, which takes a sealed one.
 * Answers how long it stays, or `undefined` when it was removed meanwhile.
 */
export async function saveApiKey(
  owner: string,
  provider: string,
  { apiKey, custom, remember }: { apiKey: string, custom?: CustomProvider, remember: boolean },
  seal: SealApiKey,
): Promise<'saved' | 'page' | undefined> {
  const save = {
    owner,
    provider,
    order: saves++,
    isRemoved: false,
  }
  pending.add(save)
  const sealed = await seal({
    owner,
    provider,
    custom,
    apiKey,
    remember,
  }).finally(() => pending.delete(save))
  if (save.isRemoved)
    return undefined

  const key: SavedKey = {
    ...(sealed
      ? { sealedKey: sealed.sealedKey }
      : { apiKey }),
    last4: last4Of(apiKey),
    destination: keyDestination(custom),
  }
  const replaced = { owner, provider }
  cancelPending(replaced, save.order)
  forgetTemporary(replaced)
  temporary.value = {
    ...temporary.value,
    [owner]: { ...temporary.value[owner], [provider]: key },
  }

  // Without storage the key still works in the open page.
  let isStored = false
  try {
    await change((record) => {
      const { [provider]: _, ...others } = record[owner] ?? {}
      // Removed while this waited.
      isStored = !!sealed && remember && temporary.value[owner]?.[provider] === key
      record[owner] = isStored
        ? {
            ...others,
            [provider]: { ...key, expiresAt: sealed!.expiresAt },
          }
        : others
    })
    channel?.postMessage({ replaced })
  }
  catch (error) {
    isStored = false
    console.error('Failed to store an API key:', error)
  }
  if (isStored)
    forgetTemporary(replaced)
  return isStored
    ? 'saved'
    : 'page'
}

/** Seals the owner's keys that are stored as plain text. Those stay as they are while the server cannot. */
export async function sealStoredKeys(owner: string, { providers }: AgentsSettings, seal: SealApiKey) {
  for (const [provider, { apiKey, destination }] of Object.entries(stored.value[owner] ?? {})) {
    const custom = providers[provider]?.custom
    if (!apiKey || destination !== keyDestination(custom))
      continue

    let sealed
    try {
      sealed = await seal({
        owner,
        provider,
        custom,
        apiKey,
        remember: true,
      })
    }
    catch (error) {
      console.warn(`The API key for "${provider}" was refused:`, error)
      continue
    }
    if (!sealed)
      return

    await change((record) => {
      const current = record[owner]?.[provider]
      // Not if it was removed or replaced meanwhile.
      if (current?.apiKey !== apiKey)
        return
      const { apiKey: _, ...others } = current
      record[owner]![provider] = { ...others, sealedKey: sealed.sealedKey, expiresAt: sealed.expiresAt }
    })
    channel?.postMessage({})
  }
}

/** Removes one key of an owner or all, in every tab. */
export async function removeApiKeys(owner: string, provider?: string) {
  const forgotten = { owner, provider }
  cancelPending(forgotten)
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

export async function removeUnclaimedKeys(provider?: string) {
  await removeApiKeys(UNCLAIMED, provider)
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
    const known = Object.values(record)
    for (const [provider, { apiKey: text, custom }] of old) {
      const apiKey = text?.trim()
      const last4 = apiKey && last4Of(apiKey)
      const destination = keyDestination(custom)
      // A sealed one can only be recognized by its end.
      if (!apiKey || known.some(({ [provider]: key }) => key && key.last4 === last4 && key.destination === destination))
        continue
      record[UNCLAIMED] = {
        ...record[UNCLAIMED],
        [provider]: {
          apiKey,
          last4,
          destination,
        },
      }
    }
  })
  await update<AgentsSettings>(SETTINGS, current => current && withoutApiKeys(current) as any)
  channel?.postMessage({})
}
