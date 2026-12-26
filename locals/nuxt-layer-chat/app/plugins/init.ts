import { randomStr } from '@namesmt/utils'

export default defineNuxtPlugin({
  name: 'chat-init',
  dependsOn: ['local-auth'],
  parallel: true,
  setup(nuxtApp) {
    if (!import.meta.server) {
      const { $auth } = useNuxtApp()

      nuxtApp.hook('auth:signOut', () => {
        leavingAccount.value = $auth.user?.id
        return forgetAccountThreads($auth.user?.id)
      })
      // A session can also end by itself or in another tab. `$auth` only changes when the API said so.
      watch(() => $auth.user?.id, (_, accountId) => {
        leavingAccount.value = undefined
        if (accountId)
          forgetAccountThreads(accountId).catch(console.error)
      })
    }

    return {
      provide: {
        init: {
          /** Groups the threads a guest starts in this tab. */
          sessionId: `session_${Date.now()}_${randomStr(8)}`,
        },
      },
    }
  },
})
