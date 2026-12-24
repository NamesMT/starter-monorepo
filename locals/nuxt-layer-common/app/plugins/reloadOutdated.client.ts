import { joinURL } from 'ufo'

/**
 * Reloads when a file of this build is gone, and on the way to another page once a newer build is live.
 *
 * Nuxt's own plugin does the same, but also between addresses of one page. The first message of a chat
 * moves it from `/chat` to `/chat/<id>`, where a reload would end the reply.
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
