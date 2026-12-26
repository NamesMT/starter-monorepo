import type { CustomProvider } from '@local/common/src/chat'
import { keyOwner } from './api-keys'
import { chatErrorMessage } from './chat'

export interface SealedKey {
  sealedKey: string
  expiresAt: number
  owner: 'account' | 'guest'
}
export interface SealRequest {
  /** From `keyOwner`. */
  owner: string
  provider: string
  custom?: CustomProvider
  apiKey: string
  remember: boolean
}
export type SealApiKey = (request: SealRequest) => Promise<SealedKey | undefined>

/** Has the server encrypt a key. `undefined`: it cannot now, or has no secret for it. */
export function useSealApiKey(): SealApiKey {
  const { convexApiUrl } = useRuntimeConfig().public
  const { $auth, $refreshAuth } = useNuxtApp()

  async function request({ provider, custom, apiKey, remember }: SealRequest): Promise<SealedKey | undefined> {
    const response = await fetch(`${convexApiUrl}/api/chat/keys/seal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...($auth.token && { Authorization: `Bearer ${$auth.token}` }),
      },
      body: JSON.stringify({
        provider,
        custom: custom && { type: custom.type, baseURL: custom.baseURL },
        apiKey,
        remember,
      }),
    }).catch(() => undefined)

    if (response?.ok)
      return await response.json()
    // The key or the address is refused, and trying later would not change that.
    if (response?.status === 400)
      throw new Error(chatErrorMessage(await response.text()))
    return undefined
  }

  return async (args) => {
    // The server seals for whoever is signed in, who can change meanwhile.
    const isOwner = () => keyOwner($auth.user?.id) === args.owner
    if (!isOwner())
      return undefined

    let sealed = await request(args)
    if (sealed?.owner === 'guest' && $auth.loggedIn) {
      // The token had expired. If Convex doesn't know the account at all, it is a guest there.
      await $refreshAuth()
      sealed = isOwner()
        ? await request(args)
        : undefined
    }
    return isOwner()
      ? sealed
      : undefined
  }
}
