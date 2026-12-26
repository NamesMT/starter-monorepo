import { getConvexEnvs } from 'backend-convex/dev'
import { config } from 'dotenv'

import.meta.env.TARGET ??= import.meta.env.NODE_ENV

if (import.meta.env.TARGET === 'workerdLocal') {
  config({
    path: ['.env.workerd.dev.local', '.env.workerd.dev'],
    quiet: true,
  })
  import.meta.env.NUXT_PUBLIC_CONVEX_URL ||= (await getConvexEnvs()).CONVEX_URL || ''
}
else if (import.meta.env.TARGET === 'development') {
  config({
    path: ['.env.dev.local', '.env.dev'],
    quiet: true,
  })
  import.meta.env.NUXT_PUBLIC_CONVEX_URL ||= (await getConvexEnvs()).CONVEX_URL || ''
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
  convex: import.meta.env.NUXT_PUBLIC_CONVEX_URL,
  // Fallback metadata: the i18n setup also defines translatable `nuxtSiteConfig.name` /
  // `nuxtSiteConfig.description` keys (`@local/locales`), which take precedence.
  name: 'starter-monorepo',
  description: 'A multi-purpose monorepo starter on pnpm and Turborepo. Take the full web stack or strip it down, and add Rust or any other language beside TypeScript.',
}

// Convex's HTTP actions: in the cloud at `.convex.site`, on this machine at another port.
const { CONVEX_URL, CONVEX_SITE_URL } = await getConvexEnvs()
const convexApiUrl = CONVEX_SITE_URL && siteConfig.convex === CONVEX_URL
  ? CONVEX_SITE_URL
  : siteConfig.convex.replace('.convex.cloud', '.convex.site')

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  extends: ['@local/nuxt-layer-chat', '@local/nuxt-layer-common'],

  devServer: {
    port: Number(URL.parse(siteConfig.url)?.port) || 3300,
  },

  runtimeConfig: {
    // Keys within public are also exposed client-side
    public: {
      frontendUrl: siteConfig.url,
      backendUrl: siteConfig.backend,
      convexUrl: siteConfig.convex,
      convexApiUrl,
    },
  },

  routeRules: {
    // A demo, not for search engines.
    '/test': { robots: false },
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
    // `frontend/` already contains the shared (global) bucket merged in, see `@local/locales/entry.ts`.
    translationDir: '../../locals/locales/dist/frontend',
  },
})
