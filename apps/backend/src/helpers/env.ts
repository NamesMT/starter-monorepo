import { DetailedError } from '@namesmt/utils'
import { env } from 'std-env'

/** Answers 503 and names the missing variables when a provider is not set up. */
export function requireEnv(provider: string, code: string, names: string[]) {
  const missing = names.filter(name => !env[name])
  if (missing.length)
    throw new DetailedError(`${provider} is not configured, missing env: ${missing.join(', ')}`, { statusCode: 503, code })
}
