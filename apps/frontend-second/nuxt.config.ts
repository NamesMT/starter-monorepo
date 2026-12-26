import { config } from 'dotenv'

import.meta.env.TARGET ??= import.meta.env.NODE_ENV

if (import.meta.env.TARGET === 'development') {
  config({
    path: ['.env.dev.local', '.env.dev'],
    quiet: true,
  })
}
else {
  config({
    path: ['.env.prod.local', '.env.prod'],
    quiet: true,
  })
}

const siteConfig = {
  url: import.meta.env.NUXT_PUBLIC_FRONTEND_URL,
  backend: import.meta.env.NUXT_PUBLIC_BACKEND_URL,
  convex: import.meta.env.NUXT_PUBLIC_CONVEX_URL || '',
  name: 'starter-monorepo / second',
  description: 'A second Nuxt app consuming the shared `@local/nuxt-layer-common` base layer.',
}

export default defineNuxtConfig({
  extends: ['@local/nuxt-layer-common'],

  devServer: {
    port: Number(URL.parse(siteConfig.url)?.port) || 3301,
  },

  runtimeConfig: {
    public: {
      frontendUrl: siteConfig.url,
      backendUrl: siteConfig.backend,
      convexUrl: siteConfig.convex,
      convexApiUrl: siteConfig.convex.replace('.convex.cloud', '.convex.site'),
    },
  },

  imports: {
    dirs: [
      '~/composables/**',
      '~/utils/**',
    ],
  },

  components: [
    {
      path: '~/components',
      pathPrefix: false,
    },
  ],

  css: [
    '~/assets/css/theme.css',
  ],

  site: {
    url: siteConfig.url,
    name: siteConfig.name,
    description: siteConfig.description,
  },

  i18n: {
    metaBaseUrl: siteConfig.url,
    translationDir: '../../locals/locales/dist/frontend',
  },
})
