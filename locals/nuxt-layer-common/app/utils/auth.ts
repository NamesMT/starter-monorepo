import { tokenRefreshAt } from '@local/common/src/utils/authToken'
import { withQuery } from 'ufo'

/**
 * How long to wait before asking the backend for the auth state again: when it would refresh the
 * token, at most 15 minutes, at least 30 seconds.
 */
export function authRefreshDelay(token: string | null, now = Date.now()) {
  const max = 15 * 60_000
  if (!token)
    return max

  try {
    const { iat, exp } = JSON.parse(atob(token.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/')))
    return exp === undefined
      ? max
      : Math.min(max, Math.max(30_000, tokenRefreshAt({ iat, exp }) - now))
  }
  catch {
    return max
  }
}

export interface getSignInUrlParams {
  query?: Record<string, string>
}
export function getSignInUrl({ query }: getSignInUrlParams = {}) {
  const { $apiUrl } = useNuxtApp()

  return withQuery(`${$apiUrl}/api/auth/login`, {
    path: useRequestURL().pathname,
    ...query,
  })
}

export function getSignOutUrl() {
  const { $apiUrl } = useNuxtApp()

  return `${$apiUrl}/api/auth/logout`
}
