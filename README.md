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

To make a copy yours, run `pnpm run init`.
An AI agent can adapt the rest to your needs, see [Utilities](#utilities).

## What's inside?

### Overview of the tech

⏩ This template is powered by [Turborepo](https://turborepo.dev/).

😊 Out-of-the-box, this repo is configured for an SSG `frontend` Nuxt app, and a `backend` Hono app that will be the main API, to optimize on cost and simplicity.
- You can change the `apps/frontend`'s `build` script to `nuxt build` to enable SSR bundle, but some features like authentication will require manual upgrade by you.

🌩️ [SST](https://sst.dev/), an Infrastructure-as-Code solution, with powerful [Live](https://sst.dev/docs/live) development.  
- SST is 100% opt-in, by using `sst` CLI commands yourself, like `sst dev`,  
  simply remove `sst` dependency and `sst.config.ts` if you want to use another solution.
- `sst dev` runs the `backend` on Lambda, a [deploy](#deploy) also hosts the `frontend`.

🔐 Comes with authentication boilerplate via [**WorkOS AuthKit**](https://workos.com/), see: [`apps/backend/src/api/auth`](./apps/backend/src/api/auth)
- Add the `WORKOS_*` env variables and register your address, see [Deploy](#deploy).
- Please note that by default `backend` comes with a cookies-based session manager, which have great DX, security and does not require an external database (which also means great performance), but as the `backend` is decoupled with the Nuxt's SSR server, it will not work well with SSR (the session/auth state is not shared).  
So, if you use SSR, you should implement another auth solution.
  - If you have a good session manager implementation, a PR is greatly appreciated!

🔗 End-to-end types: the frontends call the `backend` through Hono's RPC client, and the same routes produce an OpenAPI spec with a Scalar UI.

🎨 Nuxt frontends share one [layer](./locals/nuxt-layer-common/README.md): UnoCSS with a shadcn-vue kit, Tanstack Query, color mode and translations.

🔎 [Nuxt SEO](https://nuxtseo.com/) is set up: sitemap, `robots.txt`, OG images, and `llms.txt` with Markdown copies for AI agents.
- `robots.txt` allows search engines and AI assistants to use the content. Set `aiReady.contentSignal` in the layer's [`nuxt.config.ts`](./locals/nuxt-layer-common/nuxt.config.ts) if you don't want that.
- `nuxt generate` writes every page and its Markdown copy in the default language. Visitors with another saved language get the switch in the browser, so search engines index only the default one.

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

| Directory | Release target | Output |
| --- | --- | --- |
| [apps/greeting](./apps/greeting/README.md) | `@namesmt/starter-greeting` | ESM library with TypeScript declarations |
| [apps/greeting-cli](./apps/greeting-cli/README.md) | `@namesmt/starter-greeting-cli` | Standalone `greet` executable |

The CLI bundles the library from source at build time. You can ship either package first. Release the CLI again to include later library fixes.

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
  + 🚀 `pnpm run init` makes a fresh copy yours: it asks for a name, an address and whether to keep AI chat. Commit first, so you can review and undo its changes.
  + 🤖 Initialization prompt for AI Agents to modify the monorepo according to your needs.
    * To start, open the chat with your AI Agent, and include the [`INIT_PROMPT.md`](./INIT_PROMPT.md) file in your prompt.

### Build

To build all apps and packages, run the following command:  
`pnpm run build`

### Develop

If you just want a quick check out, without having to set up anything, you can use `pnpm run dev:noConvex`, this skips `backend-convex`, the only component that needs an [initial setup](./apps/backend-convex/README.md#first-run). Features that use it are then disabled (AI Chat). Sign-in stays unavailable (its routes answer 503 `AUTH_NOT_CONFIGURED`) until you set the `WORKOS_*` keys in `apps/backend/.env.dev.local`.

To develop all apps and packages, run the following command:  
`pnpm run dev`

By default, the access URL is set to: `127.0.0.1:3300` (`frontend`); `frontend-second` boots on `127.0.0.1:3301`.

For local environment variables and secrets, copy an app's `.env.dev` to `.env.dev.local`, which git ignores.

#### Wrangler / Cloudflare Workers (Local dev via workerd)

Both local setups need two cookie secrets, which the Node dev server makes up by itself. Copy `.dev.vars.example` to `.dev.vars`, generate two different values with `openssl rand -hex 32` and set them there. It also replaces the production addresses of `wrangler.jsonc` with local ones. Wrangler reads local bindings separately from the Node dev server, and builds the backend itself.

##### API-only setup `workerd` for Workers bindings:

* Initial one-time setup:
  * Configure `apps/frontend/.env.dev.local`: set `NUXT_PUBLIC_BACKEND_URL=https://127.0.0.1:3450`
  * In `.dev.vars`, change port 3450 to 3300: the frontend is opened there
  * Run `mkdir -p apps/frontend/.output/public` so that wrangler does not error about assets folder not found
* Run `pnpm run dev:worker` in one terminal, and `pnpm run dev` in another terminal, you can develop with HMR just like normal! (`127.0.0.1:3300`).

##### **Full** setup (everything behaves like `workerd`) for 100% Cloudflare `workerd` runtime testing:
* Initial one-time setup:
  * (Optional) Config [`apps/frontend/.env.workerd.dev`](apps/frontend/.env.workerd.dev) if you use convex or use different ip/port.
* When your `frontend` change, manually build a new static dist:
  * Start the local `backend` server
  * Run `build:workerdLocal` script for `frontend` to generate SSG assets
  * Close the `backend` server
* (Optional) Run the convex dev server if you use convex.
* Run `pnpm run dev:worker` to start wrangler dev server, and you can connect via `127.0.0.1:3450`.
  * The included Dev Container uses a glibc-based Arch Linux image (`namesmt/linux-stuff:arch-node-dev`), so `workerd` works out of the box. If you swap in another base image, note that `workerd` does not work with Alpine (musl).

#### IMPORTANT:

For the best development experience, for VSCode and its forks, you should use the workspace's TypeScript version instead of VSCode's shipped version, to do this, open any file with TypeScript support like `.ts`, `.vue`, then, from the IDE's command palette, run the "TypeScript: Select TypeScript Version" and choose "Use Workspace Version".

### Deploy

The site and the API share one HTTPS address, on every host except a static one. Do the first part once, then open your host.

**1. Your address.** The pages contain it, so set it before you build. `pnpm run init` does that, and removes the template's own Convex address. By hand:

* In [`apps/frontend/.env.prod`](./apps/frontend/.env.prod), set `NUXT_PUBLIC_FRONTEND_URL` and `NUXT_PUBLIC_BACKEND_URL`. The steps for AWS, your own server and containers do this for you.
* For Cloudflare, also set `FRONTEND_URL` and `WORKOS_REDIRECT_URI` in [`wrangler.jsonc`](./wrangler.jsonc), and empty `CONVEX_URL` there.

**2. Two cookie secrets.** The API answers 500 without `COOKIE_STATE_SECRET` and `AUTH_COOKIE_SECRET`. They need at least 32 characters and must differ: run `openssl rand -hex 32` for each. Changing one signs people out.

**3. Optional features.** Everything else works without them.

<details>
<summary>Sign-in with WorkOS</summary>

1. Give the API `WORKOS_CLIENT_ID`, `WORKOS_API_KEY` (a secret) and `WORKOS_REDIRECT_URI`, which is your address plus `/api/auth/callback`.
2. In the WorkOS dashboard, add that redirect URI, and your address as the sign-out URI.

</details>

<details>
<summary>Convex</summary>

> ⚠️ Its scheduled jobs delete demo data, see [`backend-convex`](#backend-convex-a-convex-app). Remove them before real use.

1. Do the [first run](./apps/backend-convex/README.md#first-run) with a Convex account, then set the same variables for production: add `--prod` to the command there, and use your own WorkOS client.
2. Run `pnpm run deploy:convex`. It prints the production address.
3. Set that address as `NUXT_PUBLIC_CONVEX_URL` for the frontend build (`apps/frontend/.env.prod`) and as `CONVEX_URL` for the API.

When both change, deploy Convex before the site.

</details>

**Check it** on any host with `curl https://YOUR_ADDRESS/api/auth/authState`. It answers `{"configured":false,"userAuth":null,"tokens":null}`, with `true` once sign-in is set up. `Invalid session configuration` means that a cookie secret is missing, too short, or the same as the other.

<details>
<summary><b>Cloudflare Workers</b></summary>

[`wrangler.jsonc`](./wrangler.jsonc) deploys the site and the API together. Settings of the API go in its `vars`, secrets do not.

Your address is `https://<name>.<your subdomain>.workers.dev`, with the `name` of `wrangler.jsonc` and the subdomain that the dashboard shows under **Workers & Pages**. For your own domain, open the Worker's **Settings → Domains & Routes** after the first deploy and add a **Custom Domain**.

**From your machine:**

```sh
pnpm exec wrangler login
pnpm run build --filter=frontend
pnpm run deploy:worker

# Only the first time
openssl rand -hex 32 | pnpm exec wrangler secret put COOKIE_STATE_SECRET
openssl rand -hex 32 | pnpm exec wrangler secret put AUTH_COOKIE_SECRET
```

**On every push:**

1. In the dashboard, create a Worker from your repository. It needs the `name` of `wrangler.jsonc`.
2. Set the build command to `pnpm run build --filter=frontend`, and keep the deploy command `npx wrangler deploy`.
3. Add the secrets under **Settings → Variables and Secrets**, with the type **Secret**. The next deploy deletes plain ones.
4. Turn on **Settings → Build → Build cache**, so that open pages keep working after a deploy. Cloudflare empties it after 7 days without a build. If a build ever fails on these files, clear the cache there.

</details>

<details>
<summary><b>AWS (CloudFront, S3 and Lambda)</b></summary>

[`sst.config.ts`](./sst.config.ts) puts everything behind one CloudFront address and creates the cookie secrets.

> Not yet tried on a real AWS account: only checked against SST's types and with a simulated AWS.

1. [Set up AWS credentials](https://sst.dev/docs/iam-credentials/) on your machine.
2. Optional: put `AWS_DOMAIN=app.example.com` and the API's settings and secrets in `apps/backend/.env.prod.local`, which git ignores. The domain has to be in Route 53, or see [SST's guide](https://sst.dev/docs/custom-domains/). `WORKOS_REDIRECT_URI` is set for you.
3. Run `pnpm run deploy:aws`. It prints the address.

Only the site's own client can send data to the API. For webhooks and other clients, set `protection` to `oac-with-edge-signing` in `sst.config.ts`.

</details>

<details>
<summary><b>Your own server</b></summary>

[home-hosted](https://github.com/NamesMT/home-hosted) runs the app, restarts it, updates it and gives it HTTPS. You need Node 24, pnpm, git, about 2 GB of free memory for the build, and a domain that points to the server.

```sh
npm install -g home-hosted
hh up # prints how to sign in to its panel

git clone <your repository> app && cd app
url=https://app.example.com
hh add app --port 3000 --autostart --cwd "$PWD" \
  --secret-env COOKIE_STATE_SECRET,AUTH_COOKIE_SECRET,WORKOS_API_KEY \
  --patch - -- node apps/backend/dist/server/node.mjs <<JSON
{
  "env": {
    "HOST": "{host}",
    "PORT": "{port}",
    "FRONTEND_URL": "$url",
    "NUXT_PUBLIC_FRONTEND_URL": "$url",
    "NUXT_PUBLIC_BACKEND_URL": "$url"
  },
  "deploy": {
    "steps": [
      { "command": "git", "args": ["pull", "--ff-only"] },
      { "command": "pnpm", "args": ["install", "--frozen-lockfile"] },
      { "command": "pnpm", "args": ["run", "build", "--filter=frontend", "--filter=backend"], "timeoutMs": 900000 }
    ]
  }
}
JSON
openssl rand -hex 32 | hh secret set app COOKIE_STATE_SECRET --stdin
openssl rand -hex 32 | hh secret set app AUTH_COOKIE_SECRET --stdin
hh deploy app
hh start app
```

* **HTTPS:** open the panel at `http://127.0.0.1:3999` (from another computer, first run `ssh -L 3999:127.0.0.1:3999 <server>`). Under **Others → Reverse Proxy**, install the engine and, on Linux, run the `setcap` command shown there. Then enter your e-mail, add a route from your domain to `app`, switch the proxy on and press **Save**. The internet must reach ports 80 and 443 of the server.
* **Start at boot:** `hh down`, then `hh service install`. On Linux, also run `loginctl enable-linger`.
* **Update:** `hh deploy app`. If a step fails, the running server stays. While the frontend is being built, pages can be missing for some seconds.
* **More settings:** `hh edit app --set env.NAME=value`, and `hh secret set app WORKOS_API_KEY` for that secret. Then `hh restart app`, or `hh deploy app` after changing a `NUXT_PUBLIC_*` value.

Without home-hosted: the app is a plain Node server, so any process manager and HTTPS proxy work. Set your address as in part 1 and build with `pnpm run build --filter=frontend --filter=backend`. Then run `pnpm -F=backend start` with `FRONTEND_URL` and the two secrets in its environment, because it reads no `.env` files. `PORT` is 3000 unless you set it.

</details>

<details>
<summary><b>Container image</b></summary>

For hosts that run containers and add HTTPS themselves. The image holds the site and the API, on port 3000.

```sh
url=https://app.example.com
docker build -t app --build-arg NUXT_PUBLIC_FRONTEND_URL=$url --build-arg NUXT_PUBLIC_BACKEND_URL=$url .
docker run -p 3000:3000 -e FRONTEND_URL=$url -e COOKIE_STATE_SECRET=... -e AUTH_COOKIE_SECRET=... app
```

The pages contain the address, so another address needs another build. The same goes for the build argument `NUXT_PUBLIC_CONVEX_URL`.

</details>

<details>
<summary><b>Static host for the site, API elsewhere</b></summary>

1. Deploy the API with one of the ways above, but set its `FRONTEND_URL` to the address of the site.
2. In `apps/frontend/.env.prod`, set `NUXT_PUBLIC_FRONTEND_URL` to the address of the site and `NUXT_PUBLIC_BACKEND_URL` to that of the API.
3. Run `pnpm run build --filter=frontend` and upload `apps/frontend/.output/public`.
4. Let the host answer unknown paths with `404.html`, and follow `_headers` and `_redirects` if it does not read them.

Sign-in only works when both share a domain, like `app.example.com` and `api.example.com`.

For **GitHub Pages**, run the [included workflow](./.github/workflows/frontend-to-gh-pages.yml) instead of steps 2 to 4. First choose **GitHub Actions** under **Settings → Pages → Source**. The site has to be at the root of its address, so use a custom domain or a `<user>.github.io` repository. The workflow takes the addresses from the repository's variables `NUXT_PUBLIC_FRONTEND_URL`, `NUXT_PUBLIC_BACKEND_URL` and, for Convex, `NUXT_PUBLIC_CONVEX_URL`.

</details>

### Release

Releases are **per package**, and run from **Actions → Release → Run workflow**
([`.github/workflows/release.yml`](./.github/workflows/release.yml)): give it a workspace package
name (e.g. `@namesmt/starter-greeting`) and, optionally, the version to ship.

It resolves the package and checks the version, runs `check`, then lets
[`repo-release`](https://github.com/namesmt/repo-release) write that package's `CHANGELOG.md`, bump
its `package.json`, commit, tag `<package>@<version>`, push, create the GitHub release, and publish
it to npm when **publish** is selected. Private packages always skip npm. A normal push to main does not publish.

1. When adapting the template, choose package names in your own scope. Update both manifests, the CLI import, TypeScript path, tsdown bundle rule, library test and repository URLs. Run `pnpm install` to refresh the workspace.
2. Preview each target with **dry-run** and an explicit higher version such as `0.1.0`. This builds the npm tarball, checks the packed entry points with publint and prints the changelog without pushing, tagging or publishing.
3. Configure [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/) separately for each package with the GitHub owner, repository and workflow filename `release.yml`. If npm requires an initial authenticated publish to create the package, first dispatch with **publish** unchecked, then publish that tagged version from its package directory with `npm publish --access public` and configure trust before the next release.
4. Dispatch once per package with **publish** checked and **dry-run** off. The package's `prepack` hook builds its distribution before npm packs it.

Run `pnpm install` first. Supply a higher SemVer without a leading `v`, whitespace or build metadata. For example, `1.0.0-rc.10` follows `1.0.0-rc.2`. Leave the version empty for an automatic bump.

Locally, `pnpm run release:check <package> [version]` validates a target before you dispatch.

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
