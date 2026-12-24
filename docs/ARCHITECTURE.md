# Architecture

## Workspace map

- pnpm workspace members: `apps/*` (applications), `packages/*` (published to npm) and `locals/*` (shared, never-published, all `"private": true`).
- `packages/greeting` and `packages/greeting-cli` — public ESM library and CLI. The CLI bundles the library from source, so each package can be published first.
- `apps/frontend` — main Nuxt 4 app, SSG via `nuxt generate`; dev `127.0.0.1:3300`.
- `apps/frontend-second` — minimal sample Nuxt app proving the layer is reusable; dev `127.0.0.1:3301`.
- `apps/backend` — main Hono API (auth, i18n, providers, OpenAPI/RPC); dev `127.0.0.1:3400`.
- `apps/backend-convex` — optional Convex backend; everything for AI chat is in its `chat/`; `pnpm run deploy:convex` deploys it, nothing else does.
  - `chat/crons.ts` wipes **all** threads and messages daily at 00:00 UTC, but only on a deployment with `DEMO_RESET=true` (cost control for the demo).
  - Attachment bytes live in Convex file storage; removing a message leaves them to the daily `clearOrphanedAttachments` sweep.
- `locals/common` — framework-agnostic shared code: `src/chat.ts`, `src/chatStream.ts`, `src/types/user.ts`, `src/utils/*`, `dev/` local TLS certs.
- `locals/common-vue` — Vue-only shared components (`GridMaker.vue`) plus its own `uno.config.ts`.
- `locals/locales` — i18n source of truth: CSVs under `src/sheets/` compile to JSON under `dist/`.
- `locals/tsconfig` — `base.tsconfig.json` and `vue.tsconfig.json` extended across the workspace.
- `locals/nuxt-layer-common` — the Nuxt layer both frontends extend (modules, shadcn kit, plugins, proxy).
- `locals/nuxt-layer-chat` — AI chat as a layer on top of it, extended by `apps/frontend`; see [`CHAT.md`](./CHAT.md).
- `scripts/` — `release-target.mjs` resolves a release package and validates its requested version; `verify-release.mjs` tests it.
- Deployment surfaces: `wrangler.jsonc` (site and API on Workers; runs the backend's build first, then bundles `apps/backend/dist/worker`), `sst.config.ts` (one CloudFront address: the site from S3, `/api` from Lambda), `Dockerfile` (both in one Node server), `.github/workflows/frontend-to-gh-pages.yml` (static site only).

## Layering rules

- Code used by more than one app goes in `locals/*`, never duplicated inside an app.
- `locals/*` is imported by source path (`@local/common/src/...`) because the packages declare no `exports`/`main`.
- Apps must provide every dependency that `@local/common` sources import; it declares only `pathe` itself, so consumers supply the rest.
- Backend `#src/providers` = 3rd-party connectors grouped by purpose (`auth/`, `baas/`, `db/`, `storage/`, `telegram/`).
- Backend `#src/services` = orchestration over providers — reserved by convention, `src/services/` does not exist yet.
- Backend `#src/helpers` = globally reusable code (`arktype`, `env`, `error`, `factory`, `i18n`, `lazy`, `openapi`).
- Backend locally reusable code sits beside its consumer as `*.helper.ts`.
- Frontend app-specific code stays in the app, shared setup in the layer; read the layer README before touching either.

## Backend composition

- `src/app.ts` is the root app: notFound → errorHandler → logger → CORS → security headers and cookie sessions (`/api/*` only) → `.route('/api', apiApp)`. `checkAuth` refreshes a session's token when it is due, so routes without it never wait on WorkOS.
- `src/dev.ts` serves the app on `srvx` with TLS from `@local/common/dev/cert`; `src/node.ts` serves it on plain HTTP for production, with the built frontend through `src/frontend.ts`; `src/aws.ts` adapts it to Lambda and holds the routes for AWS triggers, using `streamHandle` when `STREAMING_ENABLED` and not `SST_LIVE`.
- `api/` mirrors the URL path; app entries (`app.ts`, `$.ts`) only `.use` middlewares and `.route` routes.
- `$$.ts` is the index route for its folder (`src/api/$$.ts`); `$.routes.ts` holds several routes in one file.
- App entries are named `<Name>App`; route definitions are named `<Name>Route`.
- A provider is a function that creates its client when a route needs it. `lazy()` keeps clients that hold no request state (WorkOS, DynamoDB, storage); Convex and grammY get a new one per call, because requests must not share them. Postgres keeps its pool, except on Workers, where a connection belongs to one request.
- `tsdown` precompiles ArkType Types with `@ark/aot` (as do the tests), so the parser does not ship; `pnpm run dev` and SST use them uncompiled. A Type built from runtime values fails the build unless marked `// @ark-runtime`.
- Validation uses `customArktypeValidator` + `describeRoute`; errors are normalized by `errorHandler` for `HTTPException` and `DetailedError`; any other answers a generic `INTERNAL_ERROR` outside development.
- `setupOpenAPI` serves the spec and the Scalar UI under the public prefix: `/api/openapi/spec.json` and `/api/openapi/ui`. The auth middleware documents its own `security`/401, tags come from `describeRoute({ tags })` on a prefix in `api/$.ts`, and hono-openapi caches the generated spec.

## Frontend composition

- Both frontends `extends: ['@local/nuxt-layer-common']`; the layer owns modules, the shadcn-vue kit, layouts, plugins, composables, utils and the `/api/*` dev proxy.
- Layer merge: the app wins scalars/objects, arrays (`css`, `modules`) concatenate layer-first, and same-named files resolve app-first.
- `navLinks` in `app.config.ts` are the header's links; a layer adds its own, as chat does.
- Each app re-exports the layer UnoCSS config (`@local/nuxt-layer-common/uno.config`) because `@unocss/nuxt` only loads the app's own file.
- Add shadcn components only from the layer: `pnpm -F=@local/nuxt-layer-common shad-add <name>`.
- `rpcApi` plugin (`hc<typeof app>`) calls `/api/*` through the layer proxy when frontend and backend share a hostname (`enableProxy: 'auto'`), otherwise the backend URL directly; it adds `x-amz-content-sha256` for Lambda + OAC via `app/utils/aws-oac.ts`.
- `enableProxy` lives in the layer's `app/app.config.ts`; the proxy is `locals/nuxt-layer-common/server/api/[...].ts`; `index.ts` next to it covers bare `/api`, which a catch-all does not match.
- `nuxt generate` writes `.output/public` and symlinks `apps/<app>/dist` to it; CI uploads `dist`.

## Locales data flow

- Edit CSVs in `locals/locales/src/sheets/**`; `entry.ts` regenerates `dist/` on `postinstall`, in `dev` and in `build`.
- Buckets: `dist/<locale>.json` (global), `dist/frontend/*`, `dist/chat/*`, `dist/backend/*`; the global and chat buckets are folded into the frontend one.
- Backend inlines `dist/{locale}.json` + `dist/backend/{locale}.json` through literal dynamic imports in `#src/helpers/i18n.ts`.
- Frontends read `translationDir` = `locals/locales/dist/frontend` (set by the layer, overridable per app).
- `nuxtSiteConfig.name` and `nuxtSiteConfig.description` keys are required for titles/meta; locale metadata lives in `locals/locales/src/index.ts`.
