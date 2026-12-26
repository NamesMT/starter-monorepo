/** `$authReady` gives up after 3 seconds, but a slow answer must not look like no answer. */
const ANSWER_LIMIT = 10_000

/** For pages that need sign-in. It only decides what is shown: the API still has to check who asks. */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server)
    return

  const nuxtApp = useNuxtApp()
  const { $auth, $refreshAuth } = nuxtApp
  const router = useRouter()

  if (!$auth.known) {
    let isLeft = false
    const stopWatching = router.beforeEach(() => { isLeft = true })
    await Promise.race([
      $refreshAuth(),
      new Promise(resolve => setTimeout(resolve, ANSWER_LIMIT)),
    ])
    stopWatching()
    // Another page was opened meanwhile, and the router drops this one.
    if (isLeft)
      return
  }

  if ($auth.loggedIn)
    return

  const { href: path } = router.resolve({
    path: to.path,
    query: { ...to.query, signIn: undefined },
    hash: to.hash,
  })

  if (!$auth.known) {
    throw createError({
      status: 503,
      fatal: true,
      data: { retryPath: path },
    })
  }
  if (!$auth.configured) {
    throw createError({
      status: 503,
      fatal: true,
      data: { textKey: 'signInNotConfigured' },
    })
  }
  // Back from a sign-in that was cancelled or failed: asking again at once would go round in circles.
  if (to.query.signIn === 'failed') {
    throw createError({
      status: 401,
      fatal: true,
      data: { textKey: 'signInFailed', retryPath: path },
    })
  }

  return navigateTo(getSignInUrl({ path }), {
    external: true,
    // On the first page, so that "back" does not lead here and to sign-in again.
    replace: nuxtApp.isHydrating,
  })
})
