import type { LanguageModelV4 } from '@ai-sdk/provider'
import type { AgentObject, CustomProvider } from '@local/common/src/chat'
import { createAnthropic } from '@ai-sdk/anthropic'
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { parseProviderBaseUrl } from '@local/common/src/chat'
import { ConvexError } from 'convex/values'

/** Names that usually lead to a machine in the server's own network. */
const PRIVATE_HOST = /(?:^|\.)(?:localhost|localdomain|local|internal|intranet|private|corp|home|lan|home\.arpa)$/

function refusal(msg: string) {
  return new ConvexError({ status: 400, msg })
}

/**
 * The base URL to call for a user's own provider, or a refusal.
 *
 * Only the name is checked: Convex cannot look up where it leads (see "Custom providers" in
 * docs/CHAT.md).
 */
export function resolveProviderBaseUrl(custom: CustomProvider): string {
  // Any other value turns them off, so that a typo cannot leave them on.
  if ((process.env.CHAT_CUSTOM_PROVIDERS || 'on') !== 'on')
    throw refusal('Custom providers are turned off on this server')

  const baseURL = parseProviderBaseUrl(custom)
  if (!baseURL)
    throw refusal('The base URL of this custom provider is not valid')

  const { origin, protocol, hostname } = new URL(baseURL)
  const allowed = (process.env.CHAT_PRIVATE_PROVIDER_ORIGINS ?? '').split(',').map(entry => entry.trim().replace(/\/$/, ''))
  if (allowed.includes(origin))
    return baseURL

  if (protocol !== 'https:')
    throw refusal('The base URL of a custom provider must start with https://')

  const host = hostname.replace(/\.+$/, '')
  // `URL` already turned every way to write an IPv4 address into the dotted one.
  if (host.startsWith('[') || /^[\d.]+$/.test(host) || !host.includes('.') || PRIVATE_HOST.test(host))
    throw refusal('The base URL of a custom provider must have a public host name')

  return baseURL
}

/** Does not follow redirects: they would lead past the check above, and take the key along. */
const customProviderFetch: typeof fetch = async (input, init) => {
  let response: Response
  try {
    response = await fetch(input, { ...init, redirect: 'manual' })
  }
  catch (error) {
    if (init?.signal?.aborted)
      throw error
    console.warn('[chat] could not reach a custom provider:', (error as Error).name)
    throw new Error('The custom provider could not be reached. Check its base URL.')
  }

  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    throw new Error('The custom provider answered with a redirect, which is not followed. Enter the final base URL.')
  }
  return response
}

export function getCustomModel({ model, apiKey, custom }: Pick<AgentObject, 'model' | 'apiKey' | 'custom'>): LanguageModelV4 {
  if (!custom)
    throw refusal('This custom provider has no base URL')

  const settings = {
    baseURL: resolveProviderBaseUrl(custom),
    // Never `undefined`: the Anthropic SDK would send the deployment's own key instead.
    apiKey: apiKey?.trim() ?? '',
    fetch: customProviderFetch,
  }
  return custom.type === 'anthropic'
    ? createAnthropic(settings)(model)
    : createOpenAICompatible({ ...settings, name: 'custom' })(model)
}
