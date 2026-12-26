import { randomStr } from '@namesmt/utils'
import { h, render } from 'vue'

export default defineNuxtPlugin({
  name: 'chat-init',
  dependsOn: ['local-auth'],
  parallel: true,
  setup(nuxtApp) {
    if (!import.meta.server) {
      const { $auth } = useNuxtApp()
      /** Fixed when asked: the session can end while the question is open. */
      let keysToRemove: string | undefined
      let signedOutId: string | undefined

      nuxtApp.hook('auth:beforeSignOut', async (event) => {
        keysToRemove = undefined
        signedOutId = $auth.user?.id
        const owner = keyOwner($auth.user?.id)
        // A browser that cannot read its storage must not keep anyone signed in.
        const hasKeys = await Promise.race([
          hasApiKeys(owner),
          new Promise<false>(resolve => setTimeout(resolve, 2000, false)),
        ])
        if (!hasKeys)
          return

        const answer = await askAboutKeys()
        event.isCancelled ||= answer === 'cancel'
        if (answer === 'remove')
          keysToRemove = owner
      })
      nuxtApp.hook('auth:signOut', async () => {
        const accountId = $auth.user?.id
        leavingAccount.value = accountId
        const draftsOf = accountId ?? signedOutId
        if (draftsOf)
          removeDrafts(keyOwner(draftsOf))
        await Promise.all([
          forgetAccountThreads(accountId),
          keysToRemove && removeApiKeys(keysToRemove),
          keysToRemove && removeUnclaimedKeys(),
        ])
      })
      watchEffect(() => {
        if ($auth.known)
          rememberSignedIn($auth.loggedIn)
        if ($auth.user)
          allowDrafts(keyOwner($auth.user.id))
      })
      // A session can also end by itself or in another tab. `$auth` only changes when the API said so.
      watch(() => $auth.user?.id, (_, accountId) => {
        leavingAccount.value = undefined
        if (accountId)
          forgetAccountThreads(accountId).catch(console.error)
      })
    }

    /** Shown on any page, not only in the chat. */
    async function askAboutKeys() {
      const { default: SignOutKeysDialog } = await import('../components/chat/settings/SignOutKeysDialog.vue')
      return await new Promise<'remove' | 'keep' | 'cancel'>((resolve) => {
        const host = document.createElement('div')
        const dialog = h(SignOutKeysDialog, {
          onAnswer: (answer) => {
            render(null, host)
            resolve(answer)
          },
        })
        dialog.appContext = nuxtApp.vueApp._context
        render(dialog, host)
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
