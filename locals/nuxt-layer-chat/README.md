# `@local/nuxt-layer-chat`

AI chat as a [Nuxt layer](https://nuxt.com/docs/4.x/guide/going-further/layers) on top of
[`@local/nuxt-layer-common`](../nuxt-layer-common): the `/chat` page, its components and utils, and
its header link.

```ts
// apps/<app>/nuxt.config.ts
export default defineNuxtConfig({
  extends: ['@local/nuxt-layer-chat', '@local/nuxt-layer-common'],
})
```

It also brings [Nuxt MDC](https://github.com/nuxt-modules/mdc) with highlighted code (`mdc` in `nuxt.config.ts`, `app/components/mdc`).
A page of your own that renders Markdown can use `<MDC>` as long as its app extends this layer.

The app must provide a `<Logo>` component, for the sidebar.

Threads have no page of their own in the build: the host must answer `/chat/*` with `200.html`.
[`public/_redirects`](./public/_redirects) does that on Cloudflare, other hosts need the same rule in their own format.

It talks to `apps/backend-convex/chat`. How it works and how to remove it: [`docs/CHAT.md`](../../docs/CHAT.md).
