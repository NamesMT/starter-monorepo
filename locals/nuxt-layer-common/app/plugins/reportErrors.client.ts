/** Per page load: an error in a loop must not flood the log. */
const MAX_REPORTS = 5

/** Sends errors that nothing caught to the API, which logs them. `reportErrors` in the app config turns it off. */
export default defineNuxtPlugin({
  name: 'local-reportErrors',
  // With `local-rpcApi`, which it needs, before most others: it reports their errors too.
  enforce: 'pre',
  setup(nuxtApp) {
    if (!useAppConfig().reportErrors)
      return

    const router = useRouter()
    const { buildId } = useRuntimeConfig().app
    const reported = new Set<string>()

    function report(thrown: unknown) {
      const error = describeUncaughtError(thrown)
      if (!error || reported.has(error) || reported.size >= MAX_REPORTS)
        return
      reported.add(error)

      // The route's pattern, as an address can tell who or what it is about.
      const page = (router.currentRoute.value.matched.at(-1)?.path ?? '').slice(0, 200)
      // Without cookies: the log does not need to know who it was.
      nuxtApp.$apiClient?.api.clientErrors.$post({
        json: { error, page, build: buildId },
      }, {
        init: { credentials: 'omit', keepalive: true },
      }).catch(() => {})
    }

    nuxtApp.hook('vue:error', report)
    nuxtApp.hook('app:error', report)
    // Links swallow what fails on the way to another page.
    router.onError(error => report(error))
    window.addEventListener('error', event => report(event.error))
    window.addEventListener('unhandledrejection', event => report(event.reason))
  },
})
