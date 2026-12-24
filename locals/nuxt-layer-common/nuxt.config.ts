import type { LocaleMeta } from '@local/locales/src/index'
import type { Locale } from 'nuxt-i18n-micro'
import type { BundledLanguage } from 'shiki/bundle/full'
import process from 'node:process'
import { localcertKeyPath, localcertPath } from '@local/common/dev/cert'
import { defaultLocaleCode, locales } from '@local/locales/src/index'
import { basename, resolve } from 'pathe'
import { bundledLanguagesInfo } from 'shiki/bundle/full'
import optimizeExclude from 'vite-plugin-optimize-exclude'

// A layer's config aliases resolve against the consuming app, so path options below are absolute.
const currentDir = resolve(import.meta.dirname)

function genFrontendLocale({ code, languageISO, name }: LocaleMeta): Locale {
  return {
    code,
    iso: languageISO,
    dir: 'ltr',
    displayName: name,
  }
}

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  // Exposes this layer as `#layers/nuxt-layer-common` (points at the package root).
  $meta: {
    name: 'nuxt-layer-common',
  },

  devtools: { enabled: true },

  experimental: {
    watcher: 'parcel',
    typescriptPlugin: true,
  },

  devServer: {
    https: {
      cert: localcertPath,
      key: localcertKeyPath,
    },
    // If you have performance issue in dev, use `127.0.0.1` in your browser instead of `localhost` - Ref: https://github.com/nuxt/cli/issues/136
    host: '127.0.0.1',
  },

  runtimeConfig: {
    // Keys within public are also exposed client-side
    public: {
      frontendUrl: '',
      backendUrl: '',
      convexUrl: '',
      convexApiUrl: '',
    },
  },

  spaLoadingTemplate: resolve(currentDir, 'app/spa-loading-template.html'),

  app: {
    head: {
      link: [
        { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
        { rel: 'mask-icon', href: '/favicon.svg', color: '#333' },
      ],
    },
  },

  imports: {
    dirs: [
      resolve(currentDir, 'app/composables/**'),
      resolve(currentDir, 'app/utils/**'),
    ],
    presets: [
      {
        from: 'convex-vue',
        imports: ['useConvexClient', 'useConvexMutation', 'useConvexQuery'],
      },
    ],
  },

  nitro: {
    prerender: {
      // `test.html` instead of `test/index.html`, which static hosts serve at `/test/`.
      autoSubfolderIndex: false,
    },
  },

  components: [
    {
      path: resolve(currentDir, 'app/components'),
      pathPrefix: false,
    },
  ],

  vite: {
    plugins: [
      optimizeExclude() as any,
    ],
    resolve: {
      // Its toasts live in module state, and pnpm installs one copy per set of peers: without this
      // the apps call `toast()` on another copy than the one the layer's `<Sonner>` renders.
      dedupe: ['vue-sonner'],
    },
    optimizeDeps: {
      exclude: [
        'clsx',
        'embla-carousel-vue',
      ],
      include: [
        'debug',
        'shiki',
        'remark-emoji',
      ],
    },
  },

  modules: [
    '@nuxt/eslint',
    '@vueuse/nuxt',
    '@peterbud/nuxt-query',
    'nuxt-i18n-micro',
    '@nuxtjs/seo',
    '@unocss/nuxt',
    '@nuxtjs/color-mode',
    '@nuxt/image',
    '@nuxt/fonts',
    'nuxt-svgo',
    'shadcn-nuxt',
    '@nuxtjs/mdc',
  ],

  nuxtQuery: {
    autoImports: true,
  },

  mdc: {
    highlight: {
      wrapperStyle: true,
      noApiRoute: true,
      // The default engine is a 160 KB WebAssembly file.
      shikiEngine: 'javascript',
      langs: bundledLanguagesInfo.map(l => l.id) as BundledLanguage[],
    },
    keepComments: true,
  },

  i18n: {
    strategy: 'no_prefix',
    defaultLocale: defaultLocaleCode,
    fallbackLocale: defaultLocaleCode,
    locales: locales.map(genFrontendLocale),
    meta: true,
    // Shared `@local/locales` bucket by default; apps override it.
    translationDir: '../../locals/locales/dist/frontend',
  },

  // Served from our own domain. `global` also makes them available to the social preview images.
  // The first two cover every language of `@local/locales` except Chinese, the last also lacks Cyrillic:
  // those fall back to the system's font.
  fonts: {
    defaults: {
      subsets: [
        'latin',
        'latin-ext',
        'vietnamese',
        'cyrillic',
      ],
      styles: ['normal'],
    },
    families: [
      {
        name: 'Finlandica Text',
        provider: 'google',
        weights: ['400 700'],
        global: true,
      },
      {
        name: 'SN Pro',
        provider: 'google',
        weights: ['200 900'],
        global: true,
      },
      {
        name: 'Chivo Mono',
        provider: 'google',
        weights: ['100 900'],
        styles: ['normal', 'italic'],
        global: true,
      },
    ],
  },

  image: {
    domains: ['img.youtube.com', 'i.vimeocdn.com'],
    alias: {
      youtube: 'https://img.youtube.com',
      vimeo: 'https://i.vimeocdn.com',
    },
  },

  // Bundled with `@nuxtjs/seo`, like `aiReady`, which writes `llms.txt` and a Markdown copy of each page.
  skewProtection: {
    storage: {
      driver: 'fs-lite',
      // Files of earlier builds, kept so that open pages still work after a deploy. Cloudflare's build
      // cache only covers this folder for Nuxt. One per app, as each build cleans up its own.
      base: resolve(currentDir, '../../node_modules/.cache/nuxt/skew-protection', basename(process.cwd())),
    },
  },

  linkChecker: {
    enabled: false,
  },

  shadcn: {
    prefix: '',
    componentDir: resolve(currentDir, 'app/lib/shadcn/components/ui'),
  },

  // Default styling; apps append their own `css` and override these values.
  css: [
    resolve(currentDir, 'app/assets/css/main.css'),
  ],

  svgo: {
    autoImportPath: false,
    svgo: false,
    defaultImport: 'component',
  },

  // @nuxt/eslint
  eslint: {
    config: {
      // stylistic: true,
      standalone: false,
    },
  },

  telemetry: false,
  sourcemap: {
    server: false,
  },
  compatibilityDate: '2025-06-15',
})
