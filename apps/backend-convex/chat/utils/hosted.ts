import type { HostedFreeModel } from '@local/common/src/chat'
import { HOSTED_AUTO_MODEL, HOSTED_FREE_CHAIN } from '@local/common/src/chat'

/** Where to call a hosted model, or `undefined` when this deployment lacks one of its variables. */
export function hostedEndpoint({ baseURL, apiKeyEnv }: HostedFreeModel) {
  const apiKey = apiKeyEnv && process.env[apiKeyEnv]
  if (apiKeyEnv && !apiKey)
    return undefined

  const [, name] = /\{(\w+)\}/.exec(baseURL) ?? []
  const value = name && process.env[name]
  if (name && !value)
    return undefined

  return {
    apiKey: apiKey || undefined,
    baseURL: value
      ? baseURL.replace(`{${name}}`, encodeURIComponent(value))
      : baseURL,
  }
}

/** The hosted models that can answer here. */
export function usableHostedModels() {
  const ids = HOSTED_FREE_CHAIN.filter(hostedEndpoint).map(({ id }) => id)
  return ids.length
    ? [HOSTED_AUTO_MODEL, ...ids]
    : []
}

/** The model to call for a hosted selection: any that answers, when that one was removed or lost its key. */
export function resolveHostedModel(model: string) {
  return usableHostedModels().includes(model)
    ? model
    : HOSTED_AUTO_MODEL
}
