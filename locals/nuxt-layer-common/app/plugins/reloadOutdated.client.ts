import { joinURL } from 'ufo'

/**
 * Reloads when a file of this build is gone, and on the way to another page once a newer build is live.
 *
 * Nuxt's own plugin does the same, but also when a page only changes its address, such as from `/new` to
 * `/<id>` on saving. A reload then would end the requests that are still running.
 */
export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  const { baseURL } = useRuntimeConfig().app
  const chunkErrors = new Set<unknown>()

  function reloadAt(path: string) {
    reloadNuxtApp({
      path: joinURL(baseURL, path),
      persistState: true,
    })
  }

  router.beforeEach(() => { chunkErrors.clear() })
  nuxtApp.hook('app:chunkError', ({ error }) => { chunkErrors.add(error) })
  router.onError((error, to) => {
    if (chunkErrors.has(error))
      reloadAt(to.fullPath)
  })

  nuxtApp.hooks.hookOnce('app:manifest:update', () => {
    router.beforeResolve((to, from) => {
      if (to.name !== from.name)
        reloadAt(to.fullPath)
    })
  })
})
