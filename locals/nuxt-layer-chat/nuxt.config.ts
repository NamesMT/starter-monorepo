import type { BundledLanguage } from 'shiki/bundle/full'
import { resolve } from 'pathe'
import { bundledLanguagesInfo } from 'shiki/bundle/full'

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
        'debug',
        'katex',
        'shiki',
        '@shikijs/core',
        '@shikijs/engine-javascript',
        '@shikijs/transformers',
        'remark-emoji',
      ],
      // Hundreds of small modules. Finding them at the first code block would reload the page.
      exclude: ['@shikijs/langs', '@shikijs/themes'],
    },
  },

  modules: ['@nuxtjs/mdc'],

  mdc: {
    highlight: {
      wrapperStyle: true,
      noApiRoute: true,
      // The default engine is a 160 KB WebAssembly file.
      shikiEngine: 'javascript',
      // The default ones have too little contrast.
      theme: { default: 'github-light-default', dark: 'github-dark-default' },
      langs: bundledLanguagesInfo.map(l => l.id) as BundledLanguage[],
    },
    keepComments: true,
  },

  css: [
    resolve(currentDir, 'app/assets/css/mdc.css'),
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
})
