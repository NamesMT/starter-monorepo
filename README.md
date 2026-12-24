<!-- eslint-disable markdown/no-multiple-h1 -->

<div align="center">

<h1>Starter Monorepo</h1>

<h3>Monorepo is amazing!</h3>
<img src="./branding.svg" alt="Project's branding image" width="320"/>

</div>

# starter-monorepo

* [starter-monorepo](#starter-monorepo)
  * [Overview](#overview)
  * [What's inside?](#whats-inside)
    * [Overview of the tech](#overview-of-the-tech)
    * [Highlight Features / Components](#highlight-features--components)
      * [AI / LLM Chat](#ai--llm-chat)
    * [Apps and Libraries](#apps-and-libraries)
      * [`frontend`: a Nuxt 4 app.](#frontend-a-nuxt-4-app)
      * [`frontend-second`: a minimal sample app consuming the shared layer.](#frontend-second-a-minimal-sample-app-consuming-the-shared-layer)
      * [`backend`: a Hono🔥 app.](#backend-a-hono-app)
      * [`backend-convex`: a Convex app.](#backend-convex-a-convex-app)
    * [npm packages](#npm-packages)
    * [Local packages](#local-packages)
    * [Utilities](#utilities)
    * [Build](#build)
    * [Develop](#develop)
      * [Wrangler / Cloudflare Workers (Local dev via workerd)](#wrangler--cloudflare-workers-local-dev-via-workerd)
        * [API-only setup `workerd` for Workers bindings:](#api-only-setup-workerd-for-workers-bindings)
        * [**Full** setup (everything behaves like `workerd`) for 100% Cloudflare `workerd` runtime testing:](#full-setup-everything-behaves-like-workerd-for-100-cloudflare-workerd-runtime-testing)
      * [IMPORTANT:](#important)
    * [Deploy](#deploy)
    * [Release](#release)
    * [Notes](#notes)
      * [`import` ordering](#import-ordering)
      * [Dev with SSL](#dev-with-ssl)
    * [Turborepo Remote Caching](#turborepo-remote-caching)
  * [Useful Links](#useful-links)
    * [Turborepo](#turborepo)
    * [grammY](#grammy)

## Overview

This is an **opinionated, heavily tweaked** monorepo starter template to kick-start a project, whether its a fullstack project, monorepo of multiple libraries and applications, or even just one API server and its related infrastructure deployment and utilities.

Out-of-the-box with the included apps, we have a fullstack project: with a `frontend` Nuxt 4 app, a main `backend` using Hono, and a `backend-convex` Convex app.
  * General APIs, such as authentication, are handled by the main `backend`, which is designed to be serverless-compatible and can be deployed anywhere, allowing for the best possible latency, performance, and cost, according to your needs.
  * `backend-convex` is an optional, modular/add-in backend, utilized to power components like `AI Chat`.

To make a copy yours, run `pnpm run init`. It makes either a web project or one with only npm packages, without any of the web app.
To remove more, see [Removing parts](./docs/WORKFLOWS.md#removing-parts).

## What's inside?

### Overview of the tech

⏩ This template is powered by [Turborepo](https://turborepo.dev/).

😊 Out-of-the-box, this repo is configured for an SSG `frontend` Nuxt app, and a `backend` Hono app that will be the main API, to optimize on cost and simplicity.
- You can change the `apps/frontend`'s `build` script to `nuxt build` to enable SSR bundle, but some features like authentication will require manual upgrade by you.

🌩️ [SST](https://sst.dev/), an Infrastructure-as-Code solution, with powerful [Live](https://sst.dev/docs/live) development.  
- SST is 100% opt-in and not installed: `pnpm run devSST` downloads and starts it, `pnpm dlx sst deploy --stage production` deploys.  
  Remove `sst.config.ts`, `.env.sst` and the `devSST` script if you want to use another solution.
- *currently only `backend` app is configured, which will deploy a Lambda with Function URL enabled*

🔐 Comes with authentication boilerplate via [**WorkOS AuthKit**](https://workos.com/), see: [`apps/backend/src/api/auth`](./apps/backend/src/api/auth)
- *Add the `WORKOS_*` env variables, DONE!*
- Please note that by default `backend` comes with a cookies-based session manager, which have great DX, security and does not require an external database (which also means great performance), but as the `backend` is decoupled with the Nuxt's SSR server, it will not work well with SSR (the session/auth state is not shared).  
So, if you use SSR, you should implement another auth solution.
  - If you have a good session manager implementation, a PR is greatly appreciated!

🔗 End-to-end types: the frontends call the `backend` through Hono's RPC client, and the same routes produce an OpenAPI spec with a Scalar UI.

🎨 Nuxt frontends share one [layer](./locals/nuxt-layer-common/README.md): UnoCSS with a shadcn-vue kit, Tanstack Query, color mode and translations.

🔎 [Nuxt SEO](https://nuxtseo.com/) is set up: sitemap, `robots.txt`, OG images, and `llms.txt` with Markdown copies for AI agents.
- `robots.txt` allows search engines and AI assistants to use the content. Set `aiReady.contentSignal` in the layer's [`nuxt.config.ts`](./locals/nuxt-layer-common/nuxt.config.ts) if you don't want that.
- Pages render in the browser, so their Markdown copies hold only the title and description until you prerender the content.

♻️ Open pages keep working after a deploy, and offer to reload when a new version is out.

💯 JS is always [**TypeScript**](https://www.typescriptlang.org/) where possible.

### Highlight Features / Components

#### AI / LLM Chat

> The focus of the project is for broad, easy personal self-host and family/friends group-use adoption, prioritizing easy-to-access UI/UX, and completely always free cloud plans.

<details>
  <summary>A simple & friendly LLM Chat system, but still packing some powers, featuring:</summary>

  * `hosted` provider that you can control the billing of.
  * Supports other add-in **BYOK** providers, like `OpenAI`, `OpenRouter`,...
  * Seamless authentication integration with the main `backend`.
  * Beautiful syntax highlighting 🌈.
  * Thread branching, freezing, and sharing.
  * Real-time, multi-agents, multi-users support ¹.
    * Invite your families and friends, and play with the Agents together in real-time.
    * Or maybe invite your colleagues, and brainstorm together with the help and power of AI.
  * Resumable and multi-streams ¹.
    * Ask follow-up questions while the previous isn't done, the model is able to pick up what's available currently 🍳🍳.
    * Multi-users can send messages at the same time 😲😲.
  * Easy and private: guest, anonymous usage supported.
    * Your dad can just join and chat with just a link share 😉, no setup needed.
  * Mobile-friendly.
  * Fast ⚡ with local caching and optimistic updates.

`*1`: new turns stream over HTTP, while the copy received when resuming or by other real-time users in the same thread is delivered by polling, not SSE. it is intentionally chosed to be this way for more minimal infrastructure setup and wider hosting support, so smaller user groups can host their own version easily, it is still very performant and efficient.
  * The HTTP endpoint rejects `resumeStreamId` on purpose (see `apps/backend-convex/chat/http/chat.ts`); to get SSE resume you add a pub-sub and drive `ChatInterface` from it instead of its polling loop.
</details>

### Apps and Libraries

#### [`frontend`](./apps/frontend): a [Nuxt 4](https://nuxt.com/) app.
  * By default, the frontend `/api/*` routes is proxied to the `backendUrl`.
  * The `rpcApi` plugin will call the `/api/*` proxy if they're on the same domain but different ports (e.g: 127.0.0.1)
    * > this mimics a production environment where the static frontend and the backend lives on the same domain at /api, which is the most efficient configuration for Cloudfront + Lambda Function Url, or Cloudflare Workers.
    * If the `frontend` and `backend` are on different domains then the backend will be called directly without proxy.
    * Configurable through `enableProxy` in the layer's [`app.config.ts`](./locals/nuxt-layer-common/app/app.config.ts).

Both frontends extend [`@local/nuxt-layer-common`](./locals/nuxt-layer-common/README.md), which
provides the modules, design system (UnoCSS + shadcn-vue), layouts, plugins, composables, utils and
the `/api/*` dev proxy. See the layer's README for the authoring rules.

#### [`frontend-second`](./apps/frontend-second): a minimal sample app consuming the shared layer.
  * Boots on `127.0.0.1:3301`; adds only its own pages, one component, styling and `uno.config`.
  * Use it as the template for a new frontend.

#### [`backend`](./apps/backend): a [Hono🔥](https://hono.dev/) app.

#### [`backend-convex`](./apps/backend-convex): a [Convex](https://convex.dev/) app.

> ⚠️ Its crons wipe **all** threads and messages daily at 00:00 UTC for demo cost control — remove them before real use.

### npm packages

[`packages/`](./packages/README.md) holds a sample library and a sample CLI, both ready to publish to npm.

### Local packages

+ [`@local/locales`](./locals/locales/README.md): a shared central locales/i18n data library powered by [**spreadsheet-i18n**](https://github.com/NamesMT/spreadsheet-i18n--mono).
  + 🌐✨🤖 **AUTOMATIC** localization with AI, powered by [**lingo.dev**](https://lingo.dev/), just `pnpm run i18n`. It needs a `LINGODOTDEV_API_KEY` in the root `.env`.
  + 🔄️ Hot-reload and automatic-reload supported, changes are reflected in apps (`frontend`, `frontend-second`, `backend`) instantly.
+ `@local/common`: a shared library that can contain constants, functions, types.
+ `@local/common-vue`: a shared library that can contain components, constants, functions, types for vue-based apps.
+ [`@local/nuxt-layer-common`](./locals/nuxt-layer-common/README.md): the shared [Nuxt layer](https://nuxt.com/docs/4.x/guide/going-further/layers) extended by the frontend apps.
+ [`@local/nuxt-layer-chat`](./locals/nuxt-layer-chat/README.md): AI chat as a layer on top of it, extended by `frontend`. [Removable](./docs/CHAT.md#removing-chat).
+ `tsconfig`: `tsconfig.json`s used throughout the monorepo.

### Utilities

This Turborepo has some additional tools already setup for you:
+ 🧐 ESLint + stylistic formatting rules ([antfu](https://github.com/antfu/eslint-config))
+ 📦📢 [`repo-release`](https://github.com/namesmt/repo-release) script, easily generates changelog, bump version, create GitHub release, and publish your packages to npm.
+ 📚 A few more goodies like:
  + [lint-staged](https://github.com/lint-staged/lint-staged) pre-commit hook
  + 🚀 `pnpm run init` makes a fresh copy yours: it asks what you are building, for a name, an npm scope and an address, and whether to keep AI chat. Commit first, so you can review and undo its changes.

### Build

To build all apps and packages, run the following command:  
`pnpm run build`

### Develop

If you just want a quick check out, without having to set up anything, you can use `pnpm run dev:noConvex`, this skips `backend-convex`, the only component that needs an [initial setup](./apps/backend-convex/README.md#first-run). Features that use it are then disabled (AI Chat). Sign-in stays unavailable (its routes answer 503 `AUTH_NOT_CONFIGURED`) until you set the `WORKOS_*` keys in `apps/backend/.env.dev.local`.

To develop all apps and packages, do the [first run](./apps/backend-convex/README.md#first-run) of `backend-convex` once, then:  
`pnpm run dev`

By default, the access URL is set to: `127.0.0.1:3300` (`frontend`); `frontend-second` boots on `127.0.0.1:3301`.

`NUXT_APP_SECRET`, which the build log mentions, is only needed if you render OG images on a server (SSR): static builds render them all in advance.

For local environment variables and secrets, copy an app's `.env.dev` to `.env.dev.local`, which git ignores.

Before running Wrangler or deploying, [configure the two backend cookie secrets](./apps/backend/README.md#cookie-secrets). The Node dev server generates temporary keys automatically.

#### Wrangler / Cloudflare Workers (Local dev via workerd)

Both local setups need [two session secrets](./apps/backend/README.md#cookie-secrets). Generate two different values with `openssl rand -hex 32` and add them as `COOKIE_STATE_SECRET` and `AUTH_COOKIE_SECRET` to `.dev.vars` next to `wrangler.jsonc`. Wrangler reads local bindings separately from the Node dev server. Use different values for production.

##### API-only setup `workerd` for Workers bindings:

* Initial one-time setup:
  * Configure `apps/frontend/.env.dev.local`: set `NUXT_PUBLIC_BACKEND_URL=https://127.0.0.1:3450`
  * Run `mkdir -p apps/frontend/.output/public` so that wrangler does not error about assets folder not found
* Run `pnpm dlx wrangler dev` in one terminal, and `pnpm run dev` in another terminal, you can develop with HMR just like normal! (`127.0.0.1:3300`).

##### **Full** setup (everything behaves like `workerd`) for 100% Cloudflare `workerd` runtime testing:
* Initial one-time setup:
  * (Optional) Config [`apps/frontend/.env.workerd.dev`](apps/frontend/.env.workerd.dev) if you use convex or use different ip/port.
* When your `frontend` change, manually build a new static dist:
  * Start the local `backend` server
  * Run `build:workerdLocal` script for `frontend` to generate SSG assets
  * Close the `backend` server
* (Optional) Run the convex dev server if you use convex.
* Run `pnpm dlx wrangler dev` to start wrangler dev server, and you can connect via `127.0.0.1:3450`.
  * If you change the Dev Container's image, note that `workerd` does not work with Alpine (musl).

#### IMPORTANT:

For the best development experience, for VSCode and its forks, you should use the workspace's TypeScript version instead of VSCode's shipped version, to do this, open any file with TypeScript support like `.ts`, `.vue`, then, from the IDE's command palette, run the "TypeScript: Select TypeScript Version" and choose "Use Workspace Version".

### Deploy

**Cloudflare Workers**

If Cloudflare builds the project, turn on **Settings → Build → Build cache** of the Worker. Each deploy then keeps the frontend files of earlier ones, so pages that are still open keep working until they are reloaded. Cloudflare drops the cache after 7 days without a build. If a build ever fails on these files, clear the cache there.

Even public API routes use the session middleware. A 500 response with `Invalid session configuration` means a secret is missing, shorter than 32 characters, or identical to the other secret.

For an existing Worker, open **Workers & Pages → your Worker → Settings → Variables and Secrets**. Add both names as encrypted secrets and deploy. To use Wrangler instead, run the following from the repository root with the Worker name from [wrangler.jsonc](./wrangler.jsonc). Check the account and replace the example name if you renamed the Worker.

```sh
worker=starter-monorepo
wrangler whoami
wrangler secret list --name "$worker"
```

Run only the lines for missing secrets. Each write updates the live Worker. Replacing a valid key invalidates sessions that depend on it.

```sh
openssl rand -hex 32 | wrangler secret put COOKIE_STATE_SECRET --name "$worker"
openssl rand -hex 32 | wrangler secret put AUTH_COOKIE_SECRET --name "$worker"
```

If you use a named Wrangler environment, add the same `--env` selection to the list and put commands as you use for deployment. Verify that `/api/dummy/hello` on your deployed domain returns HTTP 200 if you kept the demo route.

**Other deployment options**

* You can add your custom deploy instructions in `deploy` script and `scripts/deploy.sh` in each app, it could be a full script that deploys to a platform, or necessary actions before for some platform integration deploys it, `frontend` will only start [build and deploy after all backends are deployed](./apps/frontend/turbo.json), to have context for SSG.
* The repo also contains some deployment presets samples:
  + [GitHub Action to deploy `frontend` to GitHub Pages](./.github/workflows/frontend-to-gh-pages.yml). Set `NUXT_PUBLIC_FRONTEND_URL` and `NUXT_PUBLIC_BACKEND_URL`, and `NUXT_PUBLIC_CONVEX_URL` if you use Convex, as variables of the repository.
  + [Wrangler configured to deploy fullstack to Cloudflare](./wrangler.jsonc), just run `npx wrangler deploy` or connect and deploy it through the Cloudflare Dashboard.
    + Wrangler will deploy `backend` and `frontend` at the same time, which might cause `frontend` to have old context for SSG, you should trigger a redeploy in such case.
  + [Deploy backend to Lambda via SST](./sst.config.ts)
+ Some more deploying notes:
  + `backend-convex` is disabled by default, to enable:
    + rename `_deploy` script to `deploy` in `backend-convex/package.json`
    + Run the `deploy` script once manually to get Convex's production url, set it to `NUXT_PUBLIC_CONVEX_URL` in `frontend/.env.prod` or CI / build machine env var.

### Release

See [`packages/README.md`](./packages/README.md#release-a-package): releases are per package, from **Actions → Release → Run workflow**.

### Notes

#### `import` ordering

Imports should not be separated by empty lines, and should be sorted automatically by eslint.

#### Dev with SSL

The project comes with a `localcert` SSL at `locals/common/dev` to enable HTTPS for local development (because some 3rd-party services require local dev to have HTTPS, so I enable it by default), generated with [mkcert](https://github.com/FiloSottile/mkcert), you can install mkcert, generate your own certificate and replace it, or install the `localcert.crt` to your trusted CA to remove the untrusted SSL warning.

Node does not trust these local certificates, so the `dev*` scripts load `locals/common/dev/tls.env`, which turns off its TLS verification. `build` and `deploy` always verify.

### Turborepo Remote Caching

Turborepo can use a technique known as [Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching) to share cache artifacts across machines, enabling you to share build caches with your team and CI/CD pipelines.

By default, Turborepo will cache locally. Remote Caching needs a provider: Vercel, or [a self-hosted cache](https://turborepo.dev/docs/core-concepts/remote-caching#self-hosting). For Vercel, [create an account](https://vercel.com/signup) if you have none, then run:

```
npx turbo login
```

This will authenticate the Turborepo CLI with your [Vercel account](https://vercel.com/docs/concepts/personal-accounts/overview).

Next, you can link your Turborepo to your Remote Cache by running the following command from the root of your Turborepo:

```
npx turbo link
```

## Useful Links

Learn more about the tech of the repo:

### Turborepo

- [Tasks](https://turborepo.dev/docs/crafting-your-repository/running-tasks)
- [Caching](https://turborepo.dev/docs/crafting-your-repository/caching)
- [Remote Caching](https://turborepo.dev/docs/core-concepts/remote-caching)
- [Configuration Options](https://turborepo.dev/docs/reference/configuration)
- [CLI Usage and Filtering](https://turborepo.dev/docs/reference/run)

### grammY

[https://grammy.dev](https://grammy.dev)
