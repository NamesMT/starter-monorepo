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

    const { $auth, $authReady } = useNuxtApp()
    const convexVueContext = inject<ConvexVueContext>('convex-vue')!
    convexVueContext.initClient(convexVueContext.options)
    $authReady.then(() => {
      // Again on every sign-in or out: without a token, Convex stops asking for one.
      watch(() => $auth.loggedIn, () => {
        convexVueContext.clientRef.value?.setAuth(async () => $auth.token)
      }, { immediate: true })
    })
  },
})
