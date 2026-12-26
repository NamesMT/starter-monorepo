import type { CustomProvider } from '@local/common/src/chat'
import type { UserIdentity } from 'convex/server'
import { isCustomProviderId } from '@local/common/src/chat'
import { ConvexError } from 'convex/values'
import { resolveProviderBaseUrl } from './custom-provider'

/**
 * Seals the users' API keys: encrypted with a secret of this server, they are kept by the browser,
 * which cannot read them. See "Users' own API keys" in docs/CHAT.md.
 */

const DAY = 24 * 60 * 60 * 1000
const NONCE_LENGTH = 12

/** What a sealed key can be used for. Opening it for anything else fails. */
export interface KeyUse {
  /** `null` for a guest. */
  userIdentity: UserIdentity | null
  provider: string
  custom?: Pick<CustomProvider, 'type' | 'baseURL'>
}

/** Refuses when the secret is missing or not 32 bytes. */
async function sealingKey() {
  const secret = process.env.CHAT_KEY_SECRET?.trim()
  if (secret) {
    try {
      const bytes = fromBase64(secret)
      if (bytes.length === 32)
        return await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt'])
    }
    catch {}
    console.error('[chat] CHAT_KEY_SECRET is not 32 bytes in base64, so API keys cannot be saved')
  }
  throw new ConvexError({ status: 503, msg: 'This server cannot use saved API keys right now' })
}

/** The use as text that sealing and opening must agree on. */
function describeUse({ userIdentity, provider, custom }: KeyUse) {
  return JSON.stringify([
    'chat-api-key',
    'v1',
    userIdentity && userIdentity.tokenIdentifier,
    provider,
    ...isCustomProviderId(provider) && custom
      ? [
          custom.type,
          resolveProviderBaseUrl(custom),
        ]
      : [],
  ])
}

function algorithm(nonce: Uint8Array<ArrayBuffer>, use: string) {
  return {
    name: 'AES-GCM',
    iv: nonce,
    additionalData: new TextEncoder().encode(use),
  }
}

/** `remember`: the browser keeps it, not only the open page. */
export async function sealApiKey(apiKey: string, use: KeyUse, remember: boolean) {
  const key = await sealingKey()
  const owner = use.userIdentity
    ? 'account'
    : 'guest'
  const days = remember
    ? { account: 90, guest: 7 }[owner]
    : 1
  const expiresAt = Date.now() + days * DAY

  const nonce = crypto.getRandomValues(new Uint8Array(NONCE_LENGTH))
  const content = new TextEncoder().encode(JSON.stringify({ apiKey, expiresAt }))
  const encrypted = await crypto.subtle.encrypt(algorithm(nonce, describeUse(use)), key, content)

  return {
    sealedKey: `v1.${owner}.${toBase64(nonce)}.${toBase64(new Uint8Array(encrypted))}`,
    expiresAt,
    owner,
  }
}

export async function openApiKey(sealedKey: string, keyUse: KeyUse): Promise<string> {
  const [version, owner, nonce, encrypted] = sealedKey.split('.')
  // The token may just have expired.
  if (owner === 'account' && !keyUse.userIdentity)
    throw new ConvexError({ status: 401, msg: 'Your session has ended. Sign in again to use your saved API key.' })

  // Both say themselves what is wrong.
  const key = await sealingKey()
  const use = describeUse(keyUse)

  try {
    if (version === 'v1') {
      const content = await crypto.subtle.decrypt(algorithm(fromBase64(nonce!), use), key, fromBase64(encrypted!))
      const { apiKey, expiresAt } = JSON.parse(new TextDecoder().decode(content))
      if (expiresAt > Date.now())
        return apiKey
    }
  }
  catch {}
  throw new ConvexError({ status: 400, msg: 'Your saved API key can no longer be used. Enter it again.' })
}

function toBase64(bytes: Uint8Array) {
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(''))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

function fromBase64(text: string) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0))
}
