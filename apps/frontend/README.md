# frontend

The main site, a [Nuxt 4](https://nuxt.com/) app.

It extends [`@local/nuxt-layer-common`](../../locals/nuxt-layer-common/README.md), which has the modules, UI kit, plugins and the `/api` proxy.

It also extends [`@local/nuxt-layer-chat`](../../locals/nuxt-layer-chat/README.md), which adds the AI chat page (`/chat`) and its header link.

Here is only what belongs to this app:

| File | |
| --- | --- |
| `app/pages/` | The home page, and `/test`, a demo that search engines are told to ignore |
| `app/app.config.ts` | The header's links |
| `app/layouts/default.vue`, `app/components/layouts/` | Header and footer |
| `app/components/Logo.vue`, `public/favicon.svg` | The logo |
| `app/assets/css/theme.css` | The colors |
| `app/components/OgImage/Frame.takumi.vue` | The social image |
| `nuxt.config.ts` | Addresses, port and the fallback for the site's title and description |
| `public/_headers` | Lets browsers keep the built files. Cloudflare and the backend's Node server read it, [`sst.config.ts`](../../sst.config.ts) has the same rules for AWS, and other hosts need them in their own format |
| `e2e/` | Browser tests |

The site's title, description and texts are in the [language sheets](../../locals/locales/README.md).
