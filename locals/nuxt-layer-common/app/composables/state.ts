/** Keys already being saved. */
const savedKeys = new Set<string>()

/**
 * @credit modified from pmucha/nuxt3-local-storage
 *
 * A wrapper for Nuxt3 `useState` which allows the data
 * to be saved in browser's `localStorage` as JSON.
 * The API is the same as `useState`.
 *
 * @param key A string key
 * @param defaultValue Optional default value of the key
 */
export function useLocalState<T>(key: string, defaultValue?: () => T): Ref<T> {
  const state = useState<T>(key, defaultValue)

  if (import.meta.server)
    return state

  const restore = () => {
    const storedState = localStorage.getItem(key)
    if (storedState)
      state.value = JSON.parse(storedState)
  }

  // A prerendered page has to start with the default value, as it was built.
  const nuxtApp = useNuxtApp()
  if (nuxtApp.isHydrating && nuxtApp.payload.serverRendered)
    nuxtApp.hooks.hookOnce('app:suspense:resolve', restore)
  else
    restore()

  if (!savedKeys.has(key)) {
    savedKeys.add(key)
    // Detached: one watcher serves every component using the key, so it must outlive the first.
    effectScope(true).run(() => watch(state, (value) => {
      try {
        if (value === undefined)
          localStorage.removeItem(key)
        else
          localStorage.setItem(key, JSON.stringify(value))
      }
      catch { }
    }))
  }

  return state
}
