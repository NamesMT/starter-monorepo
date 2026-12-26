# Changelog


## v6.2.0

A more dependable AI chat, and Rust that TypeScript can import.

**Share links gave an error in v6.1.0.** This release fixes them.

### New

- **Rust from TypeScript.** `sample-rust` is also built as WebAssembly, and `sample-npm-depends` imports it like any other package. `sample-rust-depends` is the same command written in Rust. See [Use Rust from TypeScript](https://github.com/NamesMT/starter-monorepo/blob/v6.2.0/packages/README.md#use-rust-from-typescript).
- **Local sign-in without an account:** `pnpm run dev:auth` starts everything with an emulator of WorkOS and test users. CI tests signing in with it.
- **Threads** can be renamed or removed from your list, and their menu works by keyboard and touch.
- **Messages:** text you haven't sent stays with its thread, also after a reload. One message can wait while a reply is still running.

### Fixed

- **Privacy:** AI providers no longer get account ids or full names.
- **Attached files** stay known to the model in later messages, and when you regenerate or edit.
- **Failed replies** are kept as errors, and a reply that was cut off says so.
- **Scrolling** follows a reply only while you are at the bottom.
- **Input methods:** Enter no longer sends a message while you choose Chinese or Japanese characters.

### Upgrading from v6.1.0

- **Chat:** deploy Convex before the site. The new fields are optional, so nothing needs a migration.
- **Rust scripts:** `scripts/cargo.mjs` is now `scripts/with-rust.mjs`, and takes the whole command: `with-rust.mjs cargo test`.
- **Without Rust,** `pnpm run check` still passes, but now also skips `sample-npm-depends`. With it, the first build takes a minute longer.

[All changes](https://github.com/NamesMT/starter-monorepo/compare/v6.1.0...v6.2.0)

## v6.1.0

Safer keys and sign-out, and projects can now take in later versions of the template.

### New

- **Encrypted API keys.** The keys that chat users save for their AI providers are encrypted by the server, so nothing in the browser can read them. They expire, belong to one account, and can be removed when signing out. See [Users' own API keys](https://github.com/NamesMT/starter-monorepo/blob/v6.1.0/docs/CHAT.md#users-own-api-keys).
- **Updates from the template.** A new project records its version and answers in `.template.json`, and Git merges later versions into it. See [the steps](https://github.com/NamesMT/starter-monorepo/blob/v6.1.0/docs/WORKFLOWS.md#update-from-the-template).
- **Pages that need sign-in:** `definePageMeta({ middleware: 'signed-in' })`.
- **One build for any address,** when the site and its API share one.
- **Rust at the root:** one Cargo workspace with a pinned version.
- **A tidy catalog:** `node scripts/workspace-yaml.mjs` drops the versions that nothing uses.
- **Request logs** with an id, as JSON in production and without queries.

### Fixed

- On a shared browser, chats of one account no longer show up for the next person.
- Signing in returns to the exact page, with its query and hash.
- Errors of AI providers no longer contain the key or the prompt, and redirects of providers are not followed.
- A message that is refused, new or edited, goes back to where you typed it.

### Upgrading from v6.0.0

- **Chat:** set `CHAT_KEY_SECRET` on Convex, or new API keys are gone when the page is reloaded. Users are asked once which of their saved keys to keep.
- **Translations** are written directly in the sheets: Lingo.dev and `pnpm run i18n` are gone. A test checks the placeholders.
- **Signing out:** call `signOut()`, not the API's address, so that personal data is cleared first.
- **Node:** 24.15 or later, or 26.
- **Dev ports** are fixed: a server stops with a message when its port is taken.
- **`.template.json`:** projects made before this version don't have one, and must write it by hand to use the update steps.

[All changes](https://github.com/NamesMT/starter-monorepo/compare/v6.0.0...v6.1.0)

## v6.0.0

starter-monorepo is now a multi-purpose starter: take the full web stack, or strip it down to what you need. TypeScript, Rust, anything.

### New

- **Start in one command.** `node scripts/init.mjs` puts your name everywhere, and leaves out what you don't want: the AI chat, or the whole web app with `--preset packages`.
- **Packages for npm and crates.io.** Samples in TypeScript and Rust, checked together and released one at a time by a manual workflow, with [repo-release](https://github.com/NamesMT/repo-release).
- **A new look.** Its own colors, fonts and parts, light and dark, recolored from one file. The second site shows how.
- **Prerendered pages** with a sitemap, social images, `llms.txt` and Markdown copies. Open tabs keep working after a deploy.
- **Six languages**, picked from the visitor's browser, and an error page that speaks them too.
- **Data samples** for Postgres, DynamoDB and S3-compatible storage.
- **AI chat:** any OpenAI- or Anthropic-compatible provider, stop, edit and regenerate, free fallback models, and share links you can revoke. Outside images load only after a click.
- **More places to run:** Cloudflare Workers, your own server, containers, static hosts, and AWS (not yet tried on a real account). See [Deploy](https://github.com/NamesMT/starter-monorepo/blob/v6.0.0/docs/DEPLOY.md).

### Safer

- Guest chats are protected by random keys that the server creates.
- Rate limits, a Content-Security-Policy, and separate secrets for general and sign-in cookies.
- CI tests the sites in a browser, the backend against real databases, and new projects made from the template on Linux and Windows.

### Upgrading from v5

A project made from the template doesn't need to follow. If you do merge these changes:

- **Cookies:** set both `COOKIE_STATE_SECRET` and `AUTH_COOKIE_SECRET`, at least 32 characters and different. Everyone signs in again.
- **Saved chats:** messages have a new format, and the code that converts them is no longer included. First deploy Convex from commit [`f4c8dfd`](https://github.com/NamesMT/starter-monorepo/tree/f4c8dfd) and run `messages:migrateToParts`, then deploy v6.
- **Daily chat wipe:** only happens with `DEMO_RESET=true`.
- **Replaced:** the shadcn toast by sonner, dayjs by `NuxtTime`, the AWS SDK by small clients, `lucide-vue-next` by `@lucide/vue`. Nuxt Image and `nuxt-svgo` are gone.
- **Moved:** the npm samples are in `packages/`, Markdown and code highlighting in the chat layer.
- **Major versions:** Hono 5, ArkType 3, VueUse 15, Nuxt SEO 6, nuxt-i18n-micro 4, WorkOS 12.

[All changes](https://github.com/NamesMT/starter-monorepo/compare/v5.0.0...v6.0.0)

## v5.0.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v4.4.0...v5.0.0)

### 🚀 Enhancements

- **frontend:** ⚠️  Replace @namesmt/vue-query-nuxt with @peterbud/nuxt-query ([8f420cb](https://github.com/NamesMT/starter-monorepo/commit/8f420cb))
- **devcontainer:** Migrate out of Alpine to Arch Linux glibc image ([768828a](https://github.com/NamesMT/starter-monorepo/commit/768828a))
- **chat:** Per-model configuration, generation profiles and personal context ([6d9ee7b](https://github.com/NamesMT/starter-monorepo/commit/6d9ee7b))
- **chat:** Built-in tools with multi-step tool calling ([437d838](https://github.com/NamesMT/starter-monorepo/commit/437d838))

### 🔥 Performance

- **chat:** Cut streaming render cost and stream bloat ([ce585cc](https://github.com/NamesMT/starter-monorepo/commit/ce585cc))

### 🩹 Fixes

- **frontend:** Register layout head outside the render scope, re-enable NuxtLoadingIndicator ([59484b0](https://github.com/NamesMT/starter-monorepo/commit/59484b0))
- Correctness and lint cleanups found while upgrading ([d54abf2](https://github.com/NamesMT/starter-monorepo/commit/d54abf2))
- **frontend:** Stop `nuxtSiteConfig.name` leaking into the page title ([9752ed2](https://github.com/NamesMT/starter-monorepo/commit/9752ed2))
- **chat:** Rebuild message streaming and attachments ([a893257](https://github.com/NamesMT/starter-monorepo/commit/a893257))
- **frontend:** Declare the chat page title meta key ([5ff99b4](https://github.com/NamesMT/starter-monorepo/commit/5ff99b4))
- **chat:** Enable tools for the hosted model and surface the capability ([270e3f8](https://github.com/NamesMT/starter-monorepo/commit/270e3f8))
- **frontend:** Make clipboard copy report real success ([34290d6](https://github.com/NamesMT/starter-monorepo/commit/34290d6))
- **frontend:** Stop prose table styles from resetting every border ([1dc7c8f](https://github.com/NamesMT/starter-monorepo/commit/1dc7c8f))
- **frontend:** Scope prose anchor styles so they stop leaking app-wide ([87146cc](https://github.com/NamesMT/starter-monorepo/commit/87146cc))
- Multi root errors ([f457909](https://github.com/NamesMT/starter-monorepo/commit/f457909))

### 💅 Refactors

- Add `GlobalProvider.vue` top-level wrap ([353a584](https://github.com/NamesMT/starter-monorepo/commit/353a584))
- Centralize locales and clean up dead code ([7ac089c](https://github.com/NamesMT/starter-monorepo/commit/7ac089c))
- **i18n:** Migrate backend to @i18n-micro/core and frontend to nuxt-i18n-micro ([bdc1c94](https://github.com/NamesMT/starter-monorepo/commit/bdc1c94))
- **backend:** Move `translate` locale into an options argument ([cbbe692](https://github.com/NamesMT/starter-monorepo/commit/cbbe692))
- **frontend:** Extract shared Nuxt layer and add frontend-second ([15ce0ed](https://github.com/NamesMT/starter-monorepo/commit/15ce0ed))

### 📖 Documentation

- README ([b6d94cb](https://github.com/NamesMT/starter-monorepo/commit/b6d94cb))
- Add AGENTS.md ([e8d54d4](https://github.com/NamesMT/starter-monorepo/commit/e8d54d4))
- Tighten and align the READMEs and AGENTS.md ([01f34cb](https://github.com/NamesMT/starter-monorepo/commit/01f34cb))

### 🏡 Chore

- Add sample to exports r2 client with `r2-main` provider ([5315a65](https://github.com/NamesMT/starter-monorepo/commit/5315a65))
- Update deps ([67db53c](https://github.com/NamesMT/starter-monorepo/commit/67db53c))
- Update deps ([403a356](https://github.com/NamesMT/starter-monorepo/commit/403a356))
- Adjust free models ([6846ab7](https://github.com/NamesMT/starter-monorepo/commit/6846ab7))
- Update deps ([3d60f3a](https://github.com/NamesMT/starter-monorepo/commit/3d60f3a))
- Update deps minor ([8b93d6b](https://github.com/NamesMT/starter-monorepo/commit/8b93d6b))
- Upgrade some major deps `@nuxtjs/` ([a43fe08](https://github.com/NamesMT/starter-monorepo/commit/a43fe08))
- Upgrade some major deps ([cff8347](https://github.com/NamesMT/starter-monorepo/commit/cff8347))
- Upgrade some major deps ([e888079](https://github.com/NamesMT/starter-monorepo/commit/e888079))
- Upgrade pnpm to 11 and align node to 24 ([4b69ecb](https://github.com/NamesMT/starter-monorepo/commit/4b69ecb))
- Upgrade pnpm to 12 ([2701185](https://github.com/NamesMT/starter-monorepo/commit/2701185))
- Update `localcert` ([f34404c](https://github.com/NamesMT/starter-monorepo/commit/f34404c))
- **vscode:** Migrate to the new js/ts.* settings keys ([cae9c27](https://github.com/NamesMT/starter-monorepo/commit/cae9c27))
- Update README ([9ce1926](https://github.com/NamesMT/starter-monorepo/commit/9ce1926))

### ✅ Tests

- **backend:** Add runtime API and helper tests ([e14d42a](https://github.com/NamesMT/starter-monorepo/commit/e14d42a))

### 🤖 CI

- Bump workflow actions and align CI Node with engines ([8645d78](https://github.com/NamesMT/starter-monorepo/commit/8645d78))
- Standardize workflow action versions (checkout/setup-node v4) ([05b5af8](https://github.com/NamesMT/starter-monorepo/commit/05b5af8))

#### ⚠️ Breaking Changes

- **frontend:** ⚠️  Replace @namesmt/vue-query-nuxt with @peterbud/nuxt-query ([8f420cb](https://github.com/NamesMT/starter-monorepo/commit/8f420cb))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))
- Trung Dang ([@NamesMT](https://github.com/NamesMT))

## v4.4.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v4.3.0...v4.4.0)

### 🚀 Enhancements

- Add DynamoDB provider sample ([da8c998](https://github.com/NamesMT/starter-monorepo/commit/da8c998))
- Add Cloudflare R2 with S3Client provider sample ([820dcff](https://github.com/NamesMT/starter-monorepo/commit/820dcff))

### 🩹 Fixes

- Css layering ([204ce95](https://github.com/NamesMT/starter-monorepo/commit/204ce95))
- **keepAuthFresh:** Deadlock if cannot refresh ([2739ac5](https://github.com/NamesMT/starter-monorepo/commit/2739ac5))
- Convex is now dumber ([4e15837](https://github.com/NamesMT/starter-monorepo/commit/4e15837))
- Tsconfig resolve ([d959e26](https://github.com/NamesMT/starter-monorepo/commit/d959e26))
- Should only call proxy on local ([0ff3694](https://github.com/NamesMT/starter-monorepo/commit/0ff3694))

### 📖 Documentation

- Revise SSR note in README ([95b03c1](https://github.com/NamesMT/starter-monorepo/commit/95b03c1))
- Simplify README for LLM Chat ([3f4a3f3](https://github.com/NamesMT/starter-monorepo/commit/3f4a3f3))
- Collapsible LLM Chat description ([9c088fb](https://github.com/NamesMT/starter-monorepo/commit/9c088fb))
- **README:** Docs maintenance ([1406838](https://github.com/NamesMT/starter-monorepo/commit/1406838))

### 🏡 Chore

- Update deps and opt-in to nuxt `typescriptPlugin` ([17a18c1](https://github.com/NamesMT/starter-monorepo/commit/17a18c1))
- Update deps ([c18fe19](https://github.com/NamesMT/starter-monorepo/commit/c18fe19))
- Nested autoimport fixed ([ef30b78](https://github.com/NamesMT/starter-monorepo/commit/ef30b78))
- Update deps ([215b7b3](https://github.com/NamesMT/starter-monorepo/commit/215b7b3))
- Update i18n key template syntax ([7301439](https://github.com/NamesMT/starter-monorepo/commit/7301439))
- Update deps ([d769824](https://github.com/NamesMT/starter-monorepo/commit/d769824))
- Update tsconfigs ([0582b46](https://github.com/NamesMT/starter-monorepo/commit/0582b46))
- Remove custom text tokens ([390b016](https://github.com/NamesMT/starter-monorepo/commit/390b016))
- `@ark/schema` ref not necessary anymore ([ea2e059](https://github.com/NamesMT/starter-monorepo/commit/ea2e059))
- Update deps ([70eb7af](https://github.com/NamesMT/starter-monorepo/commit/70eb7af))
- Support app with `baseURL` ([c16898d](https://github.com/NamesMT/starter-monorepo/commit/c16898d))
- Update deps, apply lint fixes (use pm catalog) ([f1f59c4](https://github.com/NamesMT/starter-monorepo/commit/f1f59c4))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))
- Trung Dang ([@NamesMT](https://github.com/NamesMT))

## v4.3.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v4.2.0...v4.3.0)

### 🚀 Enhancements

- ⚠️  Auth improvements, refactors (desc) ([df03a02](https://github.com/NamesMT/starter-monorepo/commit/df03a02))
- ⚠️  Migrate to `WorkOS` as hosted auth, polish auth middlewares, fix logout ([1dac7e0](https://github.com/NamesMT/starter-monorepo/commit/1dac7e0))

### 🩹 Fixes

- Provider cache key typo ([b02c8e4](https://github.com/NamesMT/starter-monorepo/commit/b02c8e4))

### 📖 Documentation

- **README:** Update ([6486ceb](https://github.com/NamesMT/starter-monorepo/commit/6486ceb))

### 🏡 Chore

- Set `ArkType` vscode settings ([b68ddea](https://github.com/NamesMT/starter-monorepo/commit/b68ddea))
- Update deps ([75aaa12](https://github.com/NamesMT/starter-monorepo/commit/75aaa12))
- `objectOmit` now available in `@antfu/utils` ([499f097](https://github.com/NamesMT/starter-monorepo/commit/499f097))
- Remove constant secret so it alerts you to set one ([dfbb123](https://github.com/NamesMT/starter-monorepo/commit/dfbb123))
- Update deps ([0717bfd](https://github.com/NamesMT/starter-monorepo/commit/0717bfd))
- Update deps ([1594fba](https://github.com/NamesMT/starter-monorepo/commit/1594fba))

#### ⚠️ Breaking Changes

- ⚠️  Auth improvements, refactors (desc) ([df03a02](https://github.com/NamesMT/starter-monorepo/commit/df03a02))
- ⚠️  Migrate to `WorkOS` as hosted auth, polish auth middlewares, fix logout ([1dac7e0](https://github.com/NamesMT/starter-monorepo/commit/1dac7e0))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))
- Trung Dang ([@NamesMT](https://github.com/NamesMT))

## v4.2.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v4.1.0...v4.2.0)

### 🚀 Enhancements

- Add sample `grammy` telegram bot implement ([d0e5bbd](https://github.com/NamesMT/starter-monorepo/commit/d0e5bbd))

### 🩹 Fixes

- `activeAgent` compute ([c6e5cdb](https://github.com/NamesMT/starter-monorepo/commit/c6e5cdb))

### 💅 Refactors

- ⚠️  Reword: `RouteApp` => `Route` ([55c7fdd](https://github.com/NamesMT/starter-monorepo/commit/55c7fdd))

### 📖 Documentation

- **backend:** Update README ([5f4a082](https://github.com/NamesMT/starter-monorepo/commit/5f4a082))

### 🏡 Chore

- Update deps ([17b0497](https://github.com/NamesMT/starter-monorepo/commit/17b0497))
- Update INIT_PROMPT ([8b47fd2](https://github.com/NamesMT/starter-monorepo/commit/8b47fd2))
- Update free agents ([2fb5a2e](https://github.com/NamesMT/starter-monorepo/commit/2fb5a2e))
- Update free agents ([bd53ef7](https://github.com/NamesMT/starter-monorepo/commit/bd53ef7))
- More readable validation error ([0156b80](https://github.com/NamesMT/starter-monorepo/commit/0156b80))

### 🎨 Styles

- Fix scrollbar visibility ([7befd19](https://github.com/NamesMT/starter-monorepo/commit/7befd19))

#### ⚠️ Breaking Changes

- ⚠️  Reword: `RouteApp` => `Route` ([55c7fdd](https://github.com/NamesMT/starter-monorepo/commit/55c7fdd))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v4.1.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v4.0.0...v4.1.0)

### 🏡 Chore

- Update deps ([db2f47d](https://github.com/NamesMT/starter-monorepo/commit/db2f47d))

### 🎨 Styles

- ⚠️  Oklch colors, some syntax fixes ([234bdd2](https://github.com/NamesMT/starter-monorepo/commit/234bdd2))

#### ⚠️ Breaking Changes

- ⚠️  Oklch colors, some syntax fixes ([234bdd2](https://github.com/NamesMT/starter-monorepo/commit/234bdd2))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v4.0.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v3.1.0...v4.0.0)

### 🚀 Enhancements

- **devContainer/postCreate:** Auto install pnpm via corepack ([4646033](https://github.com/NamesMT/starter-monorepo/commit/4646033))
- Local workerd dev setup and guide ([d0d67c4](https://github.com/NamesMT/starter-monorepo/commit/d0d67c4))
- Add `repo-release` script ([ddf137f](https://github.com/NamesMT/starter-monorepo/commit/ddf137f))
- Tailwind v4 compat ([1fb0e38](https://github.com/NamesMT/starter-monorepo/commit/1fb0e38))

### 🩹 Fixes

- Shadcn-vue with Nuxt 4 ([10b6c82](https://github.com/NamesMT/starter-monorepo/commit/10b6c82))

### 💅 Refactors

- Fetch util now published as `fetch-result-please` ([78dbc65](https://github.com/NamesMT/starter-monorepo/commit/78dbc65))

### 🏡 Chore

- Update deps ([05583c9](https://github.com/NamesMT/starter-monorepo/commit/05583c9))
- Remove unnecessary `@ts-ignore` ([64ecb06](https://github.com/NamesMT/starter-monorepo/commit/64ecb06))
- Add `NuxtRouteAnnouncer` ([2decf00](https://github.com/NamesMT/starter-monorepo/commit/2decf00))
- Update deps ([ad30b2f](https://github.com/NamesMT/starter-monorepo/commit/ad30b2f))
- Update deps, use official `parseResponse` from hono ([6c536ad](https://github.com/NamesMT/starter-monorepo/commit/6c536ad))
- **p/kinde-main:** Should report when required envs are missing ([b074f36](https://github.com/NamesMT/starter-monorepo/commit/b074f36))
- Update deps ([53229b7](https://github.com/NamesMT/starter-monorepo/commit/53229b7))
- Update deps ([2feee9c](https://github.com/NamesMT/starter-monorepo/commit/2feee9c))
- Update major `hono-openapi` ([19bafc4](https://github.com/NamesMT/starter-monorepo/commit/19bafc4))
- Upgrade to `ai-sdk@5` ([93e267a](https://github.com/NamesMT/starter-monorepo/commit/93e267a))
- Update default model ([8de484e](https://github.com/NamesMT/starter-monorepo/commit/8de484e))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v3.1.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v3.0.0...v3.1.0)

### 💅 Refactors

- Update layouts, add font size tokens ([3fe8d3f](https://github.com/NamesMT/starter-monorepo/commit/3fe8d3f))

### 🏡 Chore

- Opt-in into new nuxt v4 `TS Project References` ([26b00e8](https://github.com/NamesMT/starter-monorepo/commit/26b00e8))
- Set default dev script to full dev instead of `dev:noConvex` ([b00308e](https://github.com/NamesMT/starter-monorepo/commit/b00308e))
- Housekeeping ([98116e7](https://github.com/NamesMT/starter-monorepo/commit/98116e7))
- Housekeeping ([d312a05](https://github.com/NamesMT/starter-monorepo/commit/d312a05))
- Update deps ([eb36121](https://github.com/NamesMT/starter-monorepo/commit/eb36121))
- Add `launch.json` so you can start dev with debug easily ([9174350](https://github.com/NamesMT/starter-monorepo/commit/9174350))
- Update deps ([88a89ee](https://github.com/NamesMT/starter-monorepo/commit/88a89ee))
- Minor ([8db23cf](https://github.com/NamesMT/starter-monorepo/commit/8db23cf))
- Update free models ([42c8b84](https://github.com/NamesMT/starter-monorepo/commit/42c8b84))
- Update INIT_PROMPT ([af05eb6](https://github.com/NamesMT/starter-monorepo/commit/af05eb6))
- Update INIT_PROMPT ([6d81f03](https://github.com/NamesMT/starter-monorepo/commit/6d81f03))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v3.0.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v2.0.0...v3.0.0)

### 🚀 Enhancements

- Simple AI chat demo example ([811f918](https://github.com/NamesMT/starter-monorepo/commit/811f918))
- Threads-based agents chat system (milestone 1) ([35b1abe](https://github.com/NamesMT/starter-monorepo/commit/35b1abe))
- Not found handler for Workers SPA/SSG ([c52adb9](https://github.com/NamesMT/starter-monorepo/commit/c52adb9))
- Milestone 2: refac sidebar, mobile working good ([316646d](https://github.com/NamesMT/starter-monorepo/commit/316646d))
- Thread title gen, some general fixes ([a9ed7d1](https://github.com/NamesMT/starter-monorepo/commit/a9ed7d1))
- Milestone 3: support anonymous user ([a9f94e3](https://github.com/NamesMT/starter-monorepo/commit/a9f94e3))
- InsaneUI mode, UI polishing, scroll logic changed again ([7d67d8b](https://github.com/NamesMT/starter-monorepo/commit/7d67d8b))
- Sidebar polishing: guest content, tooltip ([8996fd3](https://github.com/NamesMT/starter-monorepo/commit/8996fd3))
- Copy, branch, reval local thread, more UI polish ([eba5c3e](https://github.com/NamesMT/starter-monorepo/commit/eba5c3e))
- Branch icon and link ([a9d4f33](https://github.com/NamesMT/starter-monorepo/commit/a9d4f33))
- Frozen thread ([baff73b](https://github.com/NamesMT/starter-monorepo/commit/baff73b))
- Efficient concurrent sessions of same thread support ([2dc8e80](https://github.com/NamesMT/starter-monorepo/commit/2dc8e80))
- Share Thread ([b19e1ca](https://github.com/NamesMT/starter-monorepo/commit/b19e1ca))
- Persist shared thread to local ([50dec3a](https://github.com/NamesMT/starter-monorepo/commit/50dec3a))
- Multi-user identity context support ([156b551](https://github.com/NamesMT/starter-monorepo/commit/156b551))
- Optimistic freeze and fix anonymous freezing thread from another session ([42f6adc](https://github.com/NamesMT/starter-monorepo/commit/42f6adc))
- Interactive multi-agent chat ([bf195e2](https://github.com/NamesMT/starter-monorepo/commit/bf195e2))
- Better system context system ([ccde47a](https://github.com/NamesMT/starter-monorepo/commit/ccde47a))
- Improve multi-agent system prompt ([d56d18b](https://github.com/NamesMT/starter-monorepo/commit/d56d18b))
- Language and log-in/out in Settings ([9c9b816](https://github.com/NamesMT/starter-monorepo/commit/9c9b816))
- Improve system and messages context. ([1098018](https://github.com/NamesMT/starter-monorepo/commit/1098018))
- Nickname setting ([474edc0](https://github.com/NamesMT/starter-monorepo/commit/474edc0))
- Migrate anonymous threads to user account ([7451a0b](https://github.com/NamesMT/starter-monorepo/commit/7451a0b))
- Better backend error handling ([6c777e6](https://github.com/NamesMT/starter-monorepo/commit/6c777e6))
- Elegant BYOK UI settings support ✨ ([aff549b](https://github.com/NamesMT/starter-monorepo/commit/aff549b))
- Refactor and fixes client streaming flow, user can send messages at the same time seamlessly ([d0fea42](https://github.com/NamesMT/starter-monorepo/commit/d0fea42))
- Improve and fixes nicknames ([9d070b3](https://github.com/NamesMT/starter-monorepo/commit/9d070b3))
- Improve system prompt ([db24300](https://github.com/NamesMT/starter-monorepo/commit/db24300))
- Improve system prompt again ([224dad5](https://github.com/NamesMT/starter-monorepo/commit/224dad5))
- Tip for thread context menu ([19f7f3e](https://github.com/NamesMT/starter-monorepo/commit/19f7f3e))
- Allows line breaks for mobile prompting ([a771389](https://github.com/NamesMT/starter-monorepo/commit/a771389))
- Prompt, scroll, responsive UX + fixes, cleaning, restyle threads hover ([3ccaba8](https://github.com/NamesMT/starter-monorepo/commit/3ccaba8))
- Hotkeys and search dialog ([3644a37](https://github.com/NamesMT/starter-monorepo/commit/3644a37))
- Add some more providers ([cb54cec](https://github.com/NamesMT/starter-monorepo/commit/cb54cec))
- Sample working image input modality, no db schema persist and ui render yet ([7017549](https://github.com/NamesMT/starter-monorepo/commit/7017549))

### 🔥 Performance

- Use new `MDCCached` component, more visible skeleton ([a673120](https://github.com/NamesMT/starter-monorepo/commit/a673120))
- Stuck streams resolve perf ([e310762](https://github.com/NamesMT/starter-monorepo/commit/e310762))
- Prevent invoking multiple fetches ([560bdfd](https://github.com/NamesMT/starter-monorepo/commit/560bdfd))
- Improve `resolveStuckStreamMessages` ([56328dd](https://github.com/NamesMT/starter-monorepo/commit/56328dd))

### 🩹 Fixes

- Temporary patch for Workers ([a13168f](https://github.com/NamesMT/starter-monorepo/commit/a13168f))
- New patch for hono-sessions ([1ab38c4](https://github.com/NamesMT/starter-monorepo/commit/1ab38c4))
- Correct `alertIsStreaming` check ([affa55a](https://github.com/NamesMT/starter-monorepo/commit/affa55a))
- ChatSidebar render might error ([e59667b](https://github.com/NamesMT/starter-monorepo/commit/e59667b))
- Not found handler for Workers SPA/SSG ([4b94b84](https://github.com/NamesMT/starter-monorepo/commit/4b94b84))
- Threads fetching of different users ([867cdd1](https://github.com/NamesMT/starter-monorepo/commit/867cdd1))
- Missing `interfaceSRK` ([9dac613](https://github.com/NamesMT/starter-monorepo/commit/9dac613))
- Threads sync data and orders ([c2ded57](https://github.com/NamesMT/starter-monorepo/commit/c2ded57))
- Auto scrolling not working on new convo ([99e7d3a](https://github.com/NamesMT/starter-monorepo/commit/99e7d3a))
- Branch does not work on newly chatted message ([0118ac8](https://github.com/NamesMT/starter-monorepo/commit/0118ac8))
- Should prevent frozen thread to receive new message ([bcfbcac](https://github.com/NamesMT/starter-monorepo/commit/bcfbcac))
- Incorrect count length ([3720b26](https://github.com/NamesMT/starter-monorepo/commit/3720b26))
- Should not try subscribe on empty id ([86bd8e6](https://github.com/NamesMT/starter-monorepo/commit/86bd8e6))
- Hold shift still open the share modal ([266155c](https://github.com/NamesMT/starter-monorepo/commit/266155c))
- Dev scripts should be interactive ([d9f1834](https://github.com/NamesMT/starter-monorepo/commit/d9f1834))
- `dev:full` script fix ([db932c5](https://github.com/NamesMT/starter-monorepo/commit/db932c5))
- New models doesn't work ([7f2592d](https://github.com/NamesMT/starter-monorepo/commit/7f2592d))
- Relocate and fix counter when branch ([4ecbd41](https://github.com/NamesMT/starter-monorepo/commit/4ecbd41))
- Mobile sidebar scrolling ([7f7b8d7](https://github.com/NamesMT/starter-monorepo/commit/7f7b8d7))
- Floating menu bg on mobile, better bg ([6252e7e](https://github.com/NamesMT/starter-monorepo/commit/6252e7e))
- I18n broken by VSCode Extension ([6f91020](https://github.com/NamesMT/starter-monorepo/commit/6f91020))
- Error response formatting ([9b23b3b](https://github.com/NamesMT/starter-monorepo/commit/9b23b3b))
- Do a last re-render on stream finish (MDC bug) ([3261eed](https://github.com/NamesMT/starter-monorepo/commit/3261eed))
- `getChatNickname` on new user ([ad2bb1d](https://github.com/NamesMT/starter-monorepo/commit/ad2bb1d))
- Opacity transition causing glass render bug ([df90598](https://github.com/NamesMT/starter-monorepo/commit/df90598))
- First time toggling of the theme button ([d049d2f](https://github.com/NamesMT/starter-monorepo/commit/d049d2f))
- Add `openai` provider to backend ([c6f4da4](https://github.com/NamesMT/starter-monorepo/commit/c6f4da4))
- Permissions issues ([f3d4081](https://github.com/NamesMT/starter-monorepo/commit/f3d4081))
- Simpler merging logic, fix shared thread not showing up ([7bc0f84](https://github.com/NamesMT/starter-monorepo/commit/7bc0f84))
- Needs serializing to save to IDB ([2421efc](https://github.com/NamesMT/starter-monorepo/commit/2421efc))
- Background capturing some scroll on mobile ([70bb857](https://github.com/NamesMT/starter-monorepo/commit/70bb857))
- Should not open dialog by default ([3abbb33](https://github.com/NamesMT/starter-monorepo/commit/3abbb33))
- Viewport on some mobile browsers ([9b244f4](https://github.com/NamesMT/starter-monorepo/commit/9b244f4))
- Missing i18n for search placeholder ([a9a5688](https://github.com/NamesMT/starter-monorepo/commit/a9a5688))
- Wraps `fixed` header with a container to prevent layout shifting when using modals ([1392569](https://github.com/NamesMT/starter-monorepo/commit/1392569))
- **proxy:** Should use `$apiUrl` instead ([1c37173](https://github.com/NamesMT/starter-monorepo/commit/1c37173))
- Missing sidebar background color ([47d713a](https://github.com/NamesMT/starter-monorepo/commit/47d713a))
- `UserProfileType`, move to `@local/common` ([782dd1e](https://github.com/NamesMT/starter-monorepo/commit/782dd1e))
- Waits for other projects to `tsc` ([a52617c](https://github.com/NamesMT/starter-monorepo/commit/a52617c))

### 💅 Refactors

- More conventional env file namings ([ed238fa](https://github.com/NamesMT/starter-monorepo/commit/ed238fa))
- Rename and reduce unnecessary ops in internal functions ([999ac7d](https://github.com/NamesMT/starter-monorepo/commit/999ac7d))
- Codebase beautify and general fixes ([4d45ff0](https://github.com/NamesMT/starter-monorepo/commit/4d45ff0))
- Remove unnecessary bit ([1b8b987](https://github.com/NamesMT/starter-monorepo/commit/1b8b987))
- Restructure `backend-convex` ([299cc0f](https://github.com/NamesMT/starter-monorepo/commit/299cc0f))
- Minor ([b7dd314](https://github.com/NamesMT/starter-monorepo/commit/b7dd314))
- Share dialog UX, general cleaning ([b3b35a4](https://github.com/NamesMT/starter-monorepo/commit/b3b35a4))
- Add `2.0 flash` model w/ attachment capability, some refactors ([e831f39](https://github.com/NamesMT/starter-monorepo/commit/e831f39))
- Move `GSS` to `CGP`, add shortcut and context access ([baaf475](https://github.com/NamesMT/starter-monorepo/commit/baaf475))
- **backend:** Use `console` logger directly for better cloud compat ([02dff79](https://github.com/NamesMT/starter-monorepo/commit/02dff79))
- More readable proxy implement ([ab30757](https://github.com/NamesMT/starter-monorepo/commit/ab30757))
- Cleaner theme extends defines ([fea8eac](https://github.com/NamesMT/starter-monorepo/commit/fea8eac))
- Better `commonColorVarsGen` ([98bee0a](https://github.com/NamesMT/starter-monorepo/commit/98bee0a))

### 📖 Documentation

- **README:** Update ([abe3324](https://github.com/NamesMT/starter-monorepo/commit/abe3324))
- **README:** Update ([aca8828](https://github.com/NamesMT/starter-monorepo/commit/aca8828))
- **README:** Update ([f154486](https://github.com/NamesMT/starter-monorepo/commit/f154486))
- Update note for convex ([4ba0495](https://github.com/NamesMT/starter-monorepo/commit/4ba0495))
- **README:** Note about adding AI providers ([0730423](https://github.com/NamesMT/starter-monorepo/commit/0730423))
- **README:** Note the project's mindset ([23e649d](https://github.com/NamesMT/starter-monorepo/commit/23e649d))
- **frontend:** Add note about `deploy` script including build ([c68a468](https://github.com/NamesMT/starter-monorepo/commit/c68a468))

### 🌊 Types

- **FlickeringGrid:** Minor types error ([7cd3d9f](https://github.com/NamesMT/starter-monorepo/commit/7cd3d9f))

### 🏡 Chore

- Lockfile ([da74d62](https://github.com/NamesMT/starter-monorepo/commit/da74d62))
- Update deps ([56da4da](https://github.com/NamesMT/starter-monorepo/commit/56da4da))
- Should do scroll on a timeout ([b74c5ba](https://github.com/NamesMT/starter-monorepo/commit/b74c5ba))
- Easier to escape the scroll bottom grab. ([fc3c087](https://github.com/NamesMT/starter-monorepo/commit/fc3c087))
- Clean not needed file ([493c1dc](https://github.com/NamesMT/starter-monorepo/commit/493c1dc))
- Change script to `dev:prepare` for good turbo compat ([87f1095](https://github.com/NamesMT/starter-monorepo/commit/87f1095))
- Reduce unnecessary div level ([c1f2386](https://github.com/NamesMT/starter-monorepo/commit/c1f2386))
- Milestone 1.5: initial mobile render-able ([375c96c](https://github.com/NamesMT/starter-monorepo/commit/375c96c))
- Test disable `apiRoute`, bundle all languages ([3eae5df](https://github.com/NamesMT/starter-monorepo/commit/3eae5df))
- Use `MDC` instead of `MDCCached` ([2bbe79a](https://github.com/NamesMT/starter-monorepo/commit/2bbe79a))
- Easier scroll escape ([926e495](https://github.com/NamesMT/starter-monorepo/commit/926e495))
- Logic to prevent possible multiple streams on the same message ([d436750](https://github.com/NamesMT/starter-monorepo/commit/d436750))
- Save more regularly, correct pool timing with save frequency ([639c86d](https://github.com/NamesMT/starter-monorepo/commit/639c86d))
- Add template file for OgImage ([d91fb65](https://github.com/NamesMT/starter-monorepo/commit/d91fb65))
- UI/UX/DX fixes ([6c94508](https://github.com/NamesMT/starter-monorepo/commit/6c94508))
- Minor change ([b0fd47b](https://github.com/NamesMT/starter-monorepo/commit/b0fd47b))
- Alternative config for optional convex script ([4bba9e7](https://github.com/NamesMT/starter-monorepo/commit/4bba9e7))
- Fix i18n ([d57c935](https://github.com/NamesMT/starter-monorepo/commit/d57c935))
- Should also delete messages when deleting a thread ([7cde40b](https://github.com/NamesMT/starter-monorepo/commit/7cde40b))
- Update deps (fix message outdated persist) ([b66f294](https://github.com/NamesMT/starter-monorepo/commit/b66f294))
- Bump lib, fix i18n ([d9bb7fb](https://github.com/NamesMT/starter-monorepo/commit/d9bb7fb))
- Remove debug log ([6a74ad1](https://github.com/NamesMT/starter-monorepo/commit/6a74ad1))
- SignIn should return to where you left 🫡 ([9b5499f](https://github.com/NamesMT/starter-monorepo/commit/9b5499f))
- Should not show empty nickname for logged user ([9642227](https://github.com/NamesMT/starter-monorepo/commit/9642227))
- Should navigate on left mouse only ([737f3ec](https://github.com/NamesMT/starter-monorepo/commit/737f3ec))
- Minor ([a67f92c](https://github.com/NamesMT/starter-monorepo/commit/a67f92c))
- Update deps ([fd02319](https://github.com/NamesMT/starter-monorepo/commit/fd02319))
- Minor, prepare for avatar display ([a3a29e1](https://github.com/NamesMT/starter-monorepo/commit/a3a29e1))
- Manually register lenis instead because the official module breaks `useNuxtApp` ([c2dfb4e](https://github.com/NamesMT/starter-monorepo/commit/c2dfb4e))
- Migrate to `tsdown`, remove dynamic imports vars for now bc toolchain compat ([cc52610](https://github.com/NamesMT/starter-monorepo/commit/cc52610))
- Remove bad old classes ([3df127d](https://github.com/NamesMT/starter-monorepo/commit/3df127d))
- Latest nuxt-seo compat (does not require v-if) ([c1a2352](https://github.com/NamesMT/starter-monorepo/commit/c1a2352))
- **frontend:** Add user-facing `name` for locales ([70a219c](https://github.com/NamesMT/starter-monorepo/commit/70a219c))
- Always attach local dev origin when proxy ([f28f955](https://github.com/NamesMT/starter-monorepo/commit/f28f955))
- Expose `apiUrl` ([c3b8d4c](https://github.com/NamesMT/starter-monorepo/commit/c3b8d4c))
- Update deps ([fc585dd](https://github.com/NamesMT/starter-monorepo/commit/fc585dd))
- Rollback `nuxt` to `4.0.0-alpha.3` due to `node-compile-cache` dir bug ([3989f4a](https://github.com/NamesMT/starter-monorepo/commit/3989f4a))
- Update deps (windows compat fix) ([c305185](https://github.com/NamesMT/starter-monorepo/commit/c305185))
- Rollback to Nuxt alpha 2 due to weird TS bug on some machines ([e68226c](https://github.com/NamesMT/starter-monorepo/commit/e68226c))
- Add note about `NuxtTime` ([9130df0](https://github.com/NamesMT/starter-monorepo/commit/9130df0))
- Update .gitignore ([bdc16a9](https://github.com/NamesMT/starter-monorepo/commit/bdc16a9))
- Update deps (vue-tsc 3.0) ([e0b5da3](https://github.com/NamesMT/starter-monorepo/commit/e0b5da3))
- Lint and type fixes after upgrade ([40ed83a](https://github.com/NamesMT/starter-monorepo/commit/40ed83a))
- Set tsconfig for TS references use ([a74b1fa](https://github.com/NamesMT/starter-monorepo/commit/a74b1fa))
- Set `quickcheck` to run on frontend deploy (lint & typecheck) ([8141c0d](https://github.com/NamesMT/starter-monorepo/commit/8141c0d))
- Allow test:types for `backend` and `backend-convex` to emit ([d9dddb3](https://github.com/NamesMT/starter-monorepo/commit/d9dddb3))
- Update deps ([7c75a0f](https://github.com/NamesMT/starter-monorepo/commit/7c75a0f))
- Should only show `Chat` tab if Convex exists ([6388681](https://github.com/NamesMT/starter-monorepo/commit/6388681))
- Add some more rate limits ([8536977](https://github.com/NamesMT/starter-monorepo/commit/8536977))

### 🎨 Styles

- Minor UX ([b369f8f](https://github.com/NamesMT/starter-monorepo/commit/b369f8f))
- **chat:** Better distinction between user and ai ([11ef97d](https://github.com/NamesMT/starter-monorepo/commit/11ef97d))
- Increase render size for AI card ([d056db4](https://github.com/NamesMT/starter-monorepo/commit/d056db4))
- Sidebar/interface minor ui/ux ([8f90d92](https://github.com/NamesMT/starter-monorepo/commit/8f90d92))
- More readable intro text for InsaneUI ([1f0a87c](https://github.com/NamesMT/starter-monorepo/commit/1f0a87c))
- Fix `muted-foreground` color ([aa9f02f](https://github.com/NamesMT/starter-monorepo/commit/aa9f02f))
- Minor UI ([2168cf0](https://github.com/NamesMT/starter-monorepo/commit/2168cf0))
- Fixing my palette again ([419b028](https://github.com/NamesMT/starter-monorepo/commit/419b028))
- Fix Skeleton overflowing on mobile ([3ef96fc](https://github.com/NamesMT/starter-monorepo/commit/3ef96fc))
- Prose copy button should only show when needed ([094edb9](https://github.com/NamesMT/starter-monorepo/commit/094edb9))
- Responsive scale better ([78f25b6](https://github.com/NamesMT/starter-monorepo/commit/78f25b6))
- **ProsePre:** Min-width ([8540784](https://github.com/NamesMT/starter-monorepo/commit/8540784))
- InsaneUI submit button ([0990011](https://github.com/NamesMT/starter-monorepo/commit/0990011))
- Should have transition-opacity here ([a8c84d9](https://github.com/NamesMT/starter-monorepo/commit/a8c84d9))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v2.0.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v1.2.1...v2.0.0)

### 🚀 Enhancements

- Convex shared auth integration ([c99c00d](https://github.com/NamesMT/starter-monorepo/commit/c99c00d))
- **convex:** Authenticate and rate limit for `tasks.add` ([3bd9ce7](https://github.com/NamesMT/starter-monorepo/commit/3bd9ce7))
- Add `getConvexErrorMessage` util ([bfc4675](https://github.com/NamesMT/starter-monorepo/commit/bfc4675))

### 🩹 Fixes

- Build fix due to error fetch ([23f5bd5](https://github.com/NamesMT/starter-monorepo/commit/23f5bd5))
- Correct `IsSST` rendering ([a6bb874](https://github.com/NamesMT/starter-monorepo/commit/a6bb874))

### 💅 Refactors

- Simplify view-tree ([918b5f7](https://github.com/NamesMT/starter-monorepo/commit/918b5f7))
- ⚠️  Major repo fixes and cleanup, removed PrimeVue ([daddfa0](https://github.com/NamesMT/starter-monorepo/commit/daddfa0))

### 📖 Documentation

- **README:** Minor ([3fad12b](https://github.com/NamesMT/starter-monorepo/commit/3fad12b))

### 🌊 Types

- Define schema for `tasks` table for full e2e2e type-safety ([01f4213](https://github.com/NamesMT/starter-monorepo/commit/01f4213))

### 🏡 Chore

- Initial `LoadingScreen` ([84996e4](https://github.com/NamesMT/starter-monorepo/commit/84996e4))
- Reduce console warn due to NuxtPage ([0dc6ecc](https://github.com/NamesMT/starter-monorepo/commit/0dc6ecc))
- Improve UI/UX regarding Convex test ([2577ea1](https://github.com/NamesMT/starter-monorepo/commit/2577ea1))
- Wrangler.jsonc ([5f1845a](https://github.com/NamesMT/starter-monorepo/commit/5f1845a))
- Properly populate tsconfig references ([b47bb42](https://github.com/NamesMT/starter-monorepo/commit/b47bb42))

### 🎨 Styles

- Frontend beautifying - thanks `Roo Code` ([94e1969](https://github.com/NamesMT/starter-monorepo/commit/94e1969))
- LoadingScreen beautifying - thanks `Roo Code` ([7f06a50](https://github.com/NamesMT/starter-monorepo/commit/7f06a50))
- Minor fix ([34d9663](https://github.com/NamesMT/starter-monorepo/commit/34d9663))
- Minor ([6c19dc1](https://github.com/NamesMT/starter-monorepo/commit/6c19dc1))

#### ⚠️ Breaking Changes

- ⚠️  Major repo fixes and cleanup, removed PrimeVue ([daddfa0](https://github.com/NamesMT/starter-monorepo/commit/daddfa0))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))
- Trung Dang <dangquoctrung123@gmail.com>

## v1.2.1

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v1.2.0...v1.2.1)

### 🚀 Enhancements

- Add sample route to demo Convex fetching from backend ([dd155a2](https://github.com/NamesMT/starter-monorepo/commit/dd155a2))

### 🩹 Fixes

- Lockfile ([ec2406d](https://github.com/NamesMT/starter-monorepo/commit/ec2406d))

### 🏡 Chore

- Remove lingo patch ([801e0d5](https://github.com/NamesMT/starter-monorepo/commit/801e0d5))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v1.2.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v1.1.0...v1.2.0)

### 🚀 Enhancements

- Dynamic Convex integration 🔥🔥 ([d0e9d08](https://github.com/NamesMT/starter-monorepo/commit/d0e9d08))
- Convex integration with backend ([028a161](https://github.com/NamesMT/starter-monorepo/commit/028a161))

### 🌊 Types

- **backend:** Fix import shortcut path missing `.js` ([cbaab7e](https://github.com/NamesMT/starter-monorepo/commit/cbaab7e))

### 🏡 Chore

- Improve `build/deploy` dx, turbo pipeline, fix `backend-convex` deploy on frontend build ([6ef6abc](https://github.com/NamesMT/starter-monorepo/commit/6ef6abc))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))

## v1.1.0

[compare changes](https://github.com/NamesMT/starter-monorepo/compare/v1.0.0...v1.1.0)

### 🚀 Enhancements

- **frontend:** More extensive UI (layouts) boilerplate, general adjustments and fixes ([ba56920](https://github.com/NamesMT/starter-monorepo/commit/ba56920))

### 🩹 Fixes

- Weird i18n-ally globbing and ordering bug break extension reactivity ([902300a](https://github.com/NamesMT/starter-monorepo/commit/902300a))

### 💅 Refactors

- **backend:** Use import map instead of ts alias, reduce file count ([d4338f7](https://github.com/NamesMT/starter-monorepo/commit/d4338f7))

### 📖 Documentation

- Clean CHANGELOG.md ([d0c7da8](https://github.com/NamesMT/starter-monorepo/commit/d0c7da8))

### 🏡 Chore

- **release:** V1.0.0 ([c24dff1](https://github.com/NamesMT/starter-monorepo/commit/c24dff1))
- Upgrade to Nuxt v4 alpha ([a88021b](https://github.com/NamesMT/starter-monorepo/commit/a88021b))

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))
- Trung Dang ([@NamesMT](https://github.com/NamesMT))

## v1.0.0

Initial release <3

### ❤️ Contributors

- NamesMT ([@NamesMT](https://github.com/NamesMT))
- Ikko Eltociear Ashimine <eltociear@gmail.com>
- Trung Dang ([@NamesMT](https://github.com/NamesMT))
- Turbobot <turbobot@vercel.com>

