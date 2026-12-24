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
