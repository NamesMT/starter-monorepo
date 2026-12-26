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
  /** Where to return to on this site, like `/orders?page=3`. The current page by default. */
  path?: string
  query?: Record<string, string>
}
export function getSignInUrl({ path, query }: getSignInUrlParams = {}) {
  const { $apiUrl } = useNuxtApp()
  const { pathname, search, hash } = useRequestURL()

  return withQuery(`${$apiUrl}/api/auth/login`, {
    path: path ?? pathname + search + hash,
    ...query,
  })
}

declare module '#app' {
  interface RuntimeNuxtHooks {
    /** Runs first and without a limit, to ask the person something. `isCancelled` keeps them signed in. */
    'auth:beforeSignOut': (event: { isCancelled: boolean }) => Promise<void> | void
    /** Runs before a person is sent to sign out, to clear what their browser keeps. Limited to 2 seconds. */
    'auth:signOut': () => Promise<void> | void
  }
}

const SIGN_OUT_HOOK_LIMIT = 2000

let signingOut: Promise<void> | undefined

/** Runs the two sign-out hooks, then leaves for the backend's sign-out address. A second click changes nothing. */
export function signOut() {
  return signingOut ??= leave(useNuxtApp()).finally(() => { signingOut = undefined })
}

async function leave(nuxtApp: ReturnType<typeof useNuxtApp>) {
  const event = { isCancelled: false }
  await (async () => nuxtApp.callHook('auth:beforeSignOut', event))().catch(console.error)
  if (event.isCancelled)
    return

  // Neither a slow nor a failing hook may keep anyone signed in.
  await Promise.race([
    (async () => nuxtApp.callHook('auth:signOut'))().catch(console.error),
    new Promise(resolve => setTimeout(resolve, SIGN_OUT_HOOK_LIMIT)),
  ])

  await navigateTo(`${nuxtApp.$apiUrl}/api/auth/logout`, { external: true })
}
