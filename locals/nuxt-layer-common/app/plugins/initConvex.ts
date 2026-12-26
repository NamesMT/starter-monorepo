import type { ConvexVueContext } from 'convex-vue'
import { convexVue } from 'convex-vue'

/** Without `convexUrl` there is no client: check the URL before using Convex. */
export default defineNuxtPlugin({
  enforce: 'post',
  name: 'local-initConvex',
  dependsOn: ['local-auth'],
  parallel: true,
  setup(nuxtApp) {
    const url = useRuntimeConfig().public.convexUrl
    if (!url)
      return

    nuxtApp.vueApp.use(convexVue, { url, manualInit: true })

    // Don't init if on server, see https://github.com/chris-visser/convex-vue/issues/6
    if (import.meta.server)
      return

    const { $auth, $authReady, $refreshAuth } = useNuxtApp()
    const convexVueContext = inject<ConvexVueContext>('convex-vue')!
    convexVueContext.initClient(convexVueContext.options)
    $authReady.then(() => {
      let gaveUp = false
      const setAuth = () => {
        gaveUp = false
        convexVueContext.clientRef.value?.setAuth(
          async ({ forceRefreshToken }) => {
            if (forceRefreshToken && $auth.loggedIn)
              await $refreshAuth()
            return $auth.token
          },
          (isAuthenticated) => { gaveUp = !isAuthenticated },
        )
      }

      // Without a token it accepts, Convex stops asking for one. So again for every other person, and
      // after it gave up (offline when the token expired) only once there is another token to try.
      watch(() => [$auth.user?.id, $auth.token] as const, ([id], [oldId]) => {
        // `setAuth` alone would leave the connection signed in as the previous person.
        if (oldId && id !== oldId)
          convexVueContext.clientRef.value?.client.clearAuth()
        if (id !== oldId || gaveUp)
          setAuth()
      })
      setAuth()
    })
  },
})
