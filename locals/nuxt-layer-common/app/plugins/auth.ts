import type { UserAuthState } from '@local/common/src/types/user'
import type { Reactive } from 'vue'

export type AuthState = (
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
  async setup() {
    const { $apiClient } = useNuxtApp()
    const authApi = $apiClient.api.auth

    const auth = reactive({
      loggedIn: false,
      user: null,
      token: null,
    }) as Reactive<AuthState>

    async function refreshAuth() {
      // `undefined` means the backend could not tell, which is not the same as signed out.
      const authState = await hcParse(authApi.authState.$get()).catch(() => undefined)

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

      setTimeout(refreshAuth, authState
        ? authRefreshDelay(auth.token)
        : 60_000)
    }

    if (import.meta.client) {
      // The app starts after this. A slow backend must not hold it up: `auth` then changes later.
      await Promise.race([
        refreshAuth(),
        new Promise(resolve => setTimeout(resolve, 3000)),
      ])
    }

    return {
      provide: {
        auth,
      },
    }
  },
})
