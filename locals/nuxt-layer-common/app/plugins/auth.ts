import type { UserAuthState } from '@local/common/src/types/user'
import type { Reactive } from 'vue'

export type AuthState = {
  /** `false` until the backend has answered. Being signed out means nothing before. */
  known: boolean
  /** `false` when the backend says that its sign-in variables are not set: it can only answer errors then. */
  configured: boolean
} & (
  { loggedIn: true, user: Omit<UserAuthState, 'private'>, token: string }
  | { loggedIn: false, user: null, token: null }
)

// The current plugin targets SSG and CSR, if you use SSR, you need to converts it to useState and useAsyncData for optimized performance

// Note: token is passed down for use with 3rd party integrations like Convex, if you only use `frontend` and `backend`, you can remove it to be more secure.

export default defineNuxtPlugin({
  name: 'local-auth',
  parallel: true,
  dependsOn: [
    'local-rpcApi',
  ],
  setup() {
    const { $apiClient } = useNuxtApp()
    const authApi = $apiClient.api.auth

    const auth = reactive({
      known: false,
      configured: true,
      loggedIn: false,
      user: null,
      token: null,
    }) as Reactive<AuthState>

    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let refreshing: Promise<void> | undefined

    /** Asks the backend now. Callers share one request, and it replaces the scheduled one. */
    function refreshAuth() {
      return refreshing ??= loadAuth().finally(() => { refreshing = undefined })
    }

    async function loadAuth() {
      clearTimeout(refreshTimer)

      // `undefined` means the backend could not tell, which is not the same as signed out.
      const authState = await hcParse(authApi.authState.$get()).catch(() => undefined)

      // A backend that is unreachable, or too old to tell, may well have sign-in.
      if (authState) {
        auth.known = true
        auth.configured = authState.configured !== false
      }

      if (authState?.userAuth) {
        auth.loggedIn = true
        auth.user = authState.userAuth
        auth.token = authState.tokens!.accessToken!
      }
      else if (authState) {
        auth.loggedIn = false
        auth.user = null
        auth.token = null
      }

      refreshTimer = setTimeout(refreshAuth, authState
        ? authRefreshDelay(auth.token)
        : 60_000)
    }

    /**
     * Settles when `auth` is known. The app does not wait for it: await it before anything that is
     * different for signed-in visitors. A slow backend must not hold that up for more than 3 seconds,
     * `auth` then changes later.
     */
    const authReady: Promise<void> = import.meta.client
      ? Promise.race([
          refreshAuth(),
          new Promise<void>(resolve => setTimeout(resolve, 3000)),
        ])
      : Promise.resolve()

    // The person may have signed in or out in another tab meanwhile.
    if (import.meta.client) {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible')
          refreshAuth()
      })
    }

    return {
      provide: {
        auth,
        authReady,
        refreshAuth,
      },
    }
  },
})
