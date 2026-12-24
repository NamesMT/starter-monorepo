import { resolve } from 'pathe'

// A layer's config aliases resolve against the consuming app, so path options below are absolute.
const currentDir = resolve(import.meta.dirname)

/** AI chat: its page, components and utils. Needs the chat part of `backend-convex`. */
export default defineNuxtConfig({
  // Exposes this layer as `#layers/nuxt-layer-chat` (points at the package root).
  $meta: {
    name: 'nuxt-layer-chat',
  },

  extends: ['@local/nuxt-layer-common'],

  imports: {
    dirs: [
      resolve(currentDir, 'app/utils/**'),
    ],
  },

  components: [
    {
      path: resolve(currentDir, 'app/components'),
      pathPrefix: false,
    },
  ],

  // Threads live in the browser, so there is no content to prerender. `public/_redirects` is the same rule
  // for the static host: it answers every thread's address with the empty page.
  routeRules: {
    '/chat': { ssr: false },
    '/chat/**': { ssr: false, robots: false },
  },

  // Without a Convex URL no page links to the chat, so the crawler would not find it.
  nitro: {
    prerender: {
      routes: ['/chat'],
    },
  },

  vite: {
    optimizeDeps: {
      include: [
        // `@vercel/oidc` (pulled in by `ai`) advertises an ESM `import` condition but
        // resolves to a CJS browser build, so it must be pre-bundled for interop.
        '@vercel/oidc',
      ],
    },
  },
})
