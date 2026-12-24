# Workflows

## Commands

- Install: `pnpm install`; `postinstall` runs `nuxt prepare` (apps + layer) and `@local/locales`' CSV→JSON generation.
- `lint` and the layer's tests read generated files (`apps/frontend/.nuxt/eslint.config.mjs`, the layer's `.nuxt/tsconfig.*.json`), so run `pnpm install`/`nuxt prepare` first — deleting `.nuxt` breaks `lint` until it is regenerated.
- Root tasks go through Turbo: `lint`, `test`, `test:types`, `quickcheck`, `check`, `build`, `deploy`. `lint:root` lints the files outside the packages. `deploy` only checks and builds, until you give an app a `deploy` script; [Deploy](../README.md#deploy) has the commands per host.
- `pnpm run quickcheck` = `lint` and `test:types` everywhere (fast; no tests). `pnpm run check` adds the tests — the gate CI and `release` use. Both report every failing package. `pnpm run lint` / `pnpm run test:types` / `pnpm run test` run one piece each.
- `pnpm run lint:fix` fixes what ESLint can fix, in every package. It skips Turbo's cache, which would replay the log without fixing a repeated mistake.
- `pnpm run dev` = `dev:prepare` then `dev`; `pnpm run dev:noConvex` adds `--filter=!backend-convex` and `SKIP_CONVEX=1`, which makes the other apps ignore a Convex deployment set up earlier.
- Env loading: root `dev`/`build`/`deploy` wrap Turbo in `dotenvx run`; only the `dev*` scripts add `locals/common/dev/tls.env`, which turns off Node's TLS verification for the local certificates, and Turbo hides that variable from every other task; `backend`/`backend-convex` scripts layer `.env.<mode>.local` → `.env.<mode>` → `.env` through `dotenvx`; each frontend's `nuxt.config.ts` loads `.env.<mode>.local` → `.env.<mode>` with `dotenv` (never the root `.env`), plus `.env.workerd.dev*` when `TARGET=workerdLocal`.
- `pnpm run devSST` downloads SST with `pnpm dlx` and runs `sst dev` with `.env.sst` + `tls.env` + `.env` for the frontend dev server.
- `pnpm run i18n` = `pnpm dlx lingo.dev run`, using the root `i18n.json` CSV buckets.
- `pnpm run release:check <package> [version]` validates a release target locally.
- Backend tests: `pnpm test` (Turbo, workspace) / `pnpm -F=backend test` (runs once) / `pnpm -F=backend test:watch` (watch).
- Backend tests hit the real app with `app.request()` and set `FRONTEND_URL` and the cookie secrets (plus `WORKOS_*` where auth is under test) before importing `#src/app.js`.
- `@local/common`, `@local/nuxt-layer-common`, `@local/nuxt-layer-chat`, `@local/common-vue`, `apps/frontend` and the backends all have vitest (`test`/`test:watch`); a layer's `test/` dir is outside `app/`, so Nuxt never auto-imports test files as utils. `@local/common-vue` adds `happy-dom` and `@vitejs/plugin-vue`, so that its tests can mount components.
- Frontend unit tests can't reach Nuxt's auto-imports or `useRuntimeConfig`, so they cover plain helpers and composables; `@local/nuxt-layer-chat` therefore keeps its request building in pure functions (e.g. `buildChatStreamBody`) rather than inside the fetch call.
- Frontend E2E is Playwright, outside `quickcheck` because it needs a browser and a server: `pnpm -F=frontend test:e2e` reuses a running dev server or starts one with `locals/common/dev/tls.env` (without it the dev proxy's outbound TLS call fails and every `/api` request 500s).
- `apps/frontend` extras: `build:workerdLocal` (sets `TARGET=workerdLocal`) and `preview`.
- Turbo outputs cached for `build`: `.nuxt/**`, `.output/**`, `dist/**`; `globalDependencies` are `**/.env`, `**/.env.*` and `eslint.config.js`.
- After changing a dependency, restart the dev server — Vite/HMR does not pick up new deps.

## Task graph (turbo.json)

- `build` depends on `^build`; `deploy` depends on `build`, `lint`, `test:types` and `test`, and is not cached; `dev`/`dev:prepare` are persistent/uncached, and neither is marked `interactive` so `pnpm run dev` also works without a TTY (background job, container, CI).
- `lint`, `test:types` and `test` are cached per package. `test` depends on `transit`, a task no package has: it only makes a dependency's source part of the cache key. `test:types` runs the dependencies' first, because the frontends read the declarations the backends' `tsc` emits.
- A package without a script for a task is skipped, so a fork can add tests anywhere without touching Turborepo.

## CI pipelines (`.github/workflows/`)

- `quickcheck.yml` (the file keeps its name, but runs `pnpm run check`) — every push and PR to `main`, by hand, and called by `frontend-to-gh-pages.yml`; `pnpm install --frozen-lockfile`, then `pnpm run check`. Its `services` job tests the backend's sample databases and storage against real servers from `apps/backend/compose.yaml`.
- `init.yml` — every push and PR to `main`; runs `pnpm run init` in each variant, then looks for leftovers, checks and builds the result, and bundles the Worker without deploying it.
- `docker.yml` — every push and PR to `main`; builds the image of `Dockerfile`, starts it and checks pages, unknown paths, the API and shutdown. It publishes nothing.
- `frontend-to-gh-pages.yml` — `workflow_dispatch` (the `push` block is commented out); calls `quickcheck.yml`, builds `--filter=frontend`, uploads `./apps/frontend/dist` as the Pages artifact, then deploys via `actions/deploy-pages`.
- `release.yml` — `workflow_dispatch` with inputs `package` (required), `version`, `publish` (default true), `dry-run` and `publish-only` (both default false); it is the only release path.
- Release steps: checkout with `fetch-depth: 0`, pnpm/Node 24, `npm install -g npm@12`, `pnpm install --frozen-lockfile`, `release-target.mjs`, `pnpm run check`, then `pnpm pack` and `publint --strict` on the resulting tarball in the selected public package for publish or preview, followed by `pnpm dlx repo-release@^0.8.0`.
- Release sets a git identity and refuses a dry run without an explicit version; dry run stops before committing, pushing, releasing and publishing.
- Release args: `--pkg=<package>`, `-r <version>` when given, `--bump` only without a version, then `--release --push` and `--publish` only when not private.
- `scripts/release-target.mjs` matches the workspace name, rejects a version that is not `x.y.z[-prerelease]` or not greater than the on-disk version, and emits `path=` / `publish=false` for `"private"` packages.
- Every workflow pins Node 24; pnpm itself comes from `packageManager` (`pnpm@12.3.4`).

Releasing step by step, and retrying a failed npm upload: [`packages/README.md`](../packages/README.md#release-a-package).

## Removing parts

Delete the folder, then what refers to it, then run `pnpm install` and `pnpm run check`. Search for the name of what you removed to find leftovers.

- **AI chat**: `node scripts/remove-chat.mjs`. Do this before you remove `frontend` or `backend-convex`.
- **`apps/frontend-second`**: nothing refers to it.
- **`packages/*`**: also `packages/*` in `pnpm-workspace.yaml`, `.github/workflows/release.yml`, `scripts/release-target.mjs`, `scripts/verify-release.mjs` with its call in the root `check` script, and the root `repo-release`, `release:check`, `publint` and `semver` entries.
- **`apps/backend-convex`**:
  - `apps/backend`: `src/providers/baas`, `src/api/dummy/convexTasks.ts` and their uses in `src/api/$.ts`, `src/api/dummy/hello.ts`, `src/dev.ts` and `test/api.test.ts`.
  - `apps/frontend`: `ConvexIntegrationTest.vue` and its use in `pages/test.vue`, and `getConvexEnvs` in `nuxt.config.ts`.
  - `locals/nuxt-layer-common`: `app/plugins/initConvex.ts`, `app/utils/convex.ts`, the Convex part of `app/plugins/auth.ts` and the `convex*` modules in `nuxt.config.ts`.
  - Everywhere: the `backend-convex` and `convex*` dependencies, the `tsconfig.json` references, the `*CONVEX*` variables in `.env*` and `wrangler.jsonc`, its block in `eslint.config.js`, and the `dev:noConvex` and `deploy:convex` scripts.
- **`apps/backend`**: `app/plugins/rpcApi.ts`, `app/plugins/auth.ts`, `server/` and their uses in `locals/nuxt-layer-common`; the demo calls in the frontends' pages; `main`, `build` and the variables in `wrangler.jsonc`; `.dev.vars.example`; `sst.config.ts`; `Dockerfile` with `docker.yml`; the `services` job in `quickcheck.yml`; and its block in `eslint.config.js`.
- **`apps/frontend`**: `uno.config.ts`, the `.nuxt/eslint.config.mjs` import in `eslint.config.js` (use another Nuxt app's, or drop the wrapper), `assets` in `wrangler.jsonc`, `Frontend` in `sst.config.ts`, `frontend-to-gh-pages.yml`, its lines in `Dockerfile` with the page checks in `docker.yml`, and the `devSST` script. Without any frontend, also `locals/nuxt-layer-common` and `locals/common-vue`.
- **SST**: `sst.config.ts`, `.env.sst` and the `devSST` and `deploy:aws` scripts. If nothing else runs on AWS Lambda, also `apps/backend/src/aws.ts` with its entry in `tsdown.config.ts`, and `hono-adapter-aws-lambda` with its uses in `src/`.
- **lingo.dev**: `i18n.json`, `i18n.lock` and the `i18n` script. Translations keep working from the sheets.
