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
| `public/_headers` | Lets browsers keep the built files. Cloudflare and the backend's Node server read it, [`sst.config.ts`](../../sst.config.ts) takes its rules for `/*` and has the others for AWS, and other hosts need them in their own format |
| `e2e/` | Browser tests |

## Content Security Policy

A second safety net in `public/_headers`, for every page. It only has rules that hold for every setup of the template: no plugins, no other base address, no forms to other sites, and no other site may show ours in a frame.

To add a rule, extend that one line. Build, and open your pages with the browser's console, which names everything that was blocked. A form that posts to another site, or is redirected to one, needs its address in `form-action`. The policy does not apply to the dev server, nor to the API except on AWS.

<details>
<summary>Stricter rules, and what they need</summary>

- `connect-src`: the address of the API, if it is another one, and that of Convex with both `https:` and `wss:`, and its `.convex.site` address too.
- `img-src`, `media-src` and `frame-src`: every site your pages show content from.
- `script-src` without `'unsafe-inline'`: the hash of each inline script of the built pages, about five, and different after every build. They cannot cover scripts that a host adds, such as those of Cloudflare's bot protection, which differ in every answer. On AWS, `/api/openapi/ui` needs an exception as well.

</details>

The site's title, description and texts are in the [language sheets](../../locals/locales/README.md).
