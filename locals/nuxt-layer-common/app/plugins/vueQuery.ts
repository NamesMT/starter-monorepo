import { QueryClient } from '@tanstack/vue-query'

/**
 * Hands `@peterbud/nuxt-query` a pre-configured `QueryClient`.
 *
 * Must stay `enforce: 'pre'` so the hook is registered before `nuxt-query:plugin` awaits it.
 *
 * Nothing outlives the tab. To keep a query in the browser, give it a `persister`:
 * https://tanstack.com/query/latest/docs/framework/vue/plugins/createPersister
 */
export default defineNuxtPlugin({
  name: 'local-vue-query',
  enforce: 'pre',
  setup(nuxtApp) {
    nuxtApp.hook('nuxt-query:configure', (getPluginOptions) => {
      getPluginOptions(new QueryClient({
        defaultOptions: {
          queries: {
            // Pages are prerendered, and must not call the backend at build time.
            enabled: import.meta.client,
            staleTime: 60_000,
          },
        },
      }))
    })
  },
})
