# `@local/nuxt-layer-common`

A [Nuxt 4 layer](https://nuxt.com/docs/4.x/guide/going-further/layers) holding everything the
monorepo's Nuxt frontends share: module setup, design system (UnoCSS + shadcn-vue UI kit),
layouts, global components, plugins, composables, utils and the `/api/*` dev proxy.

It is **not** a standalone app. Apps extend it and add their own pages, assets and config:

```ts
// apps/<app>/nuxt.config.ts
export default defineNuxtConfig({
  extends: ['@local/nuxt-layer-common'],
})
```

See [`apps/frontend`](../../apps/frontend) (full app) and
[`apps/frontend-second`](../../apps/frontend-second) (minimal sample) for usage.

## What lives here

| Area | Contents |
| --- | --- |
| `nuxt.config.ts` | Modules, `experimental`, dev-server TLS, Vite, SEO (with AI Ready and Skew Protection), i18n base, fonts, eslint, telemetry |
| `app/components` | Shell (`GlobalProvider`, `GlobalRegister` with the notices for a new version and for a failed sign-in), `LiquidGlassDiv`, default `OgImage/Frame.takumi.vue` |
| `app/lib/shadcn` | The shared shadcn-vue UI kit; toasts are `vue-sonner`, mounted as `<Sonner />` in `GlobalRegister` — call `toast()` / `toast.error()` |
| `app/composables` | `useLocalState`, `usePageHead` (title and description, for layouts), `useImeGuard` (for Enter and Escape in text fields) |
| `app/middleware` | `signed-in`, for pages that need sign-in |
| `app/layouts` | `default` and `basic` layouts |
| `app/error.vue` | The page for missing addresses and errors. `data: { textKey, retryPath }` in `createError` changes its text and adds "Try again" |
| `app/plugins` | `locale` (the visitor's language), `rpcApi`, `auth`, `initConvex`, `vueQuery`, `reportErrors` (sends uncaught errors to the API's log) |
| `app/utils` | Generic helpers (`cn`, `hcParse`, auth URLs, convex errors, input placeholders) |
| `app/assets/css` | Default styling: raw colors (`palette.css`), their roles and the edges of parts (`shadcn.css`) |
| `server/api` | `/api/*` proxy to `runtimeConfig.public.backendUrl` |
| `uno.config.ts` | The shared UnoCSS design system |
| `components.json` | shadcn CLI config, aliased back into `app/lib/shadcn` |

## What apps override

Nuxt merges the layer with the **app winning** for scalars/objects; array options (`css`, `modules`,
`plugins`, ...) concatenate (layer first, app last), and same-named files/routes (`app.vue`, `error.vue`, layouts,
pages, components, `server/api` handlers) resolve app-first.

Style-related contents are defaults an app overrides:

* **CSS** — the layer adds `app/assets/css/main.css` to `css`; an app adds its own
  file to `css` and wins by load order. To change some colors, set only those variables
  ([`frontend-second`'s `theme.css`](../../apps/frontend-second/app/assets/css/theme.css)); for a
  separate theme, replace the whole palette ([`frontend`](../../apps/frontend/app/assets/css/theme.css)).
* **OG image** — the layer ships `OgImage/Frame.takumi.vue`; an app replaces it with the same name.

```ts
export default defineNuxtConfig({
  extends: ['@local/nuxt-layer-common'],
  devServer: { port: 3300 }, // layer sets host/TLS only
  i18n: { translationDir: '../../locals/locales/dist/frontend' },
})
```

The shared preset loads Hugeicons from `@iconify-json/hugeicons` locally. Register additional collections in `uno.config.ts` before using their icon classes.

`@unocss/nuxt` only loads the app's own config file, so each app re-exports the design system:

```ts
// apps/<app>/uno.config.ts
import commonUnoConfig from '@local/nuxt-layer-common/uno.config'
import { mergeConfigs } from 'unocss'

export default mergeConfigs([commonUnoConfig, { /* app overrides */ }])
```

## Search engines and AI agents

[Nuxt SEO](https://nuxtseo.com/) writes the sitemap, `robots.txt`, social images and `llms.txt` with a Markdown copy of each page.

* `robots.txt` allows search engines and AI assistants to use the content. Set `aiReady.contentSignal` in `nuxt.config.ts` if you don't want that.
* To keep a page out of search engines, the sitemap and `llms.txt`, set `robots: false` in the app's `routeRules`, as `frontend` does for `/test`.
* An app with a `public/llms.txt` of its own keeps that one.

## Sign-in and sign-out

* A page that needs sign-in has `definePageMeta({ middleware: 'signed-in' })`: see [Architecture](../../docs/ARCHITECTURE.md#frontend).
* Sign in with `navigateTo(getSignInUrl(), { external: true })`. People return to the same view, or to `getSignInUrl({ path: '/orders?page=3' })`.
* Sign out with `signOut()`, never with a link to the API: it first runs the `auth:signOut` hook. A layer that keeps personal data in the browser clears it there, with `nuxtApp.hook('auth:signOut', async () => { ... })`. After 2 seconds people are signed out anyway. To ask them something first, use `auth:beforeSignOut`: it has no time limit, and `event.isCancelled = true` keeps them signed in.

## Authoring notes

* Path options in `nuxt.config.ts` must be absolute — a layer's config aliases resolve against the app.
* Apps reference layer files as `#layers/nuxt-layer-common/app/...` (alias → this package root).
* Add shadcn-vue components from **this** package (`pnpm run shad-add <component>`);
  `components.json` aliases `#layers/nuxt-layer-common/...` because `@` points at the consumer's `app/`.
