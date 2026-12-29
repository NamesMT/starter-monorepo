# Workflows

## Commands

| Command | What it does |
| --- | --- |
| `pnpm install` | Also generates the translations and Nuxt's types, which lint and the tests read |
| `pnpm run dev:noConvex` | Starts everything except Convex, and ignores a Convex deployment you set up earlier |
| `pnpm run dev` | Starts everything. Needs Convex's [first run](../apps/backend-convex/README.md#first-run) once |
| `pnpm run dev:auth` | Starts everything with [local sign-in](#local-sign-in), which needs no account anywhere |
| `pnpm run quickcheck` | Lint and types |
| `pnpm run test:fast` | Rerun failed and affected tests during development |
| `pnpm run check:fast` | Lint, types and `test:fast` |
| `pnpm run check` | Lint, types and tests, and reports every package that fails. CI and releases run it |
| `pnpm run lint:fix` | Fixes what ESLint can fix, everywhere |
| `pnpm run build` | Builds every app and package |

- One package: `pnpm -F=<package> lint`, `test:types`, `test`, `test:watch`. With `--filter=<package>`, `pnpm run build` also builds what it needs, and so does `pnpm exec turbo run test`. `sample-npm-depends` needs that.
- Restart the dev server after you change a dependency.
- `pnpm run deploy` checks and builds, then runs the `deploy` script of each app that has one. None has at first: see [Deploy](./DEPLOY.md).

## Local development

**Settings.** Copy an app's `.env.dev` to `.env.dev.local`, which git ignores, for your own values. For builds and deployments the files are `.env.prod` and `.env.prod.local`. The frontends don't read `.env`.

**Sign-in** is off until it has your `WORKOS_*` keys. To try it without them, use [local sign-in](#local-sign-in). For your own WorkOS account, set them in `apps/backend/.env.dev.local`. In the WorkOS dashboard, add `https://127.0.0.1:3300/api/auth/callback` as a redirect URI.

**Editor.** In VS Code, run **TypeScript: Select TypeScript Version** on a `.ts` file and choose the workspace's version.

**Dev container.** `.devcontainer` is for VS Code and Codespaces. It has not been tried in Codespaces yet. If you change its image, don't use Alpine: Cloudflare's local runtime doesn't run there.

### Local sign-in

`pnpm run dev:auth` starts everything with [WorkOS's emulator](https://github.com/workos/emulate) in place of WorkOS, and Convex on your machine. Nothing needs an account or a key. Sign in as `ann@example.com` or `bob@example.com`. Add more people in `apps/backend/scripts/workos-emulator.ts`.

- **It has no protection:** anyone who reaches it can sign in as anyone. It only listens on your machine, and the API refuses it (`WORKOS_API_URL`) unless `NODE_ENV` is `development`: then sign-in is off, and the log says why.
- **It takes the place of your settings** while it runs: the `WORKOS_*` ones in `apps/backend/.env.emulator` win over your files. In Convex it overwrites `CUSTOM_JWT_*`, so set those again when you go back to WorkOS. It stops if Convex is set up in the cloud, and says what to do. An address of Convex in `apps/frontend/.env.dev.local` stays in use: remove it.
- **A restart of the emulator** ends all sessions. Threads stay, because the people's ids are fixed.
- **After signing out** you see an answer of the emulator, `{"success":true}`. WorkOS would send you back to the site.

### Local HTTPS

The dev servers use HTTPS, because some sign-in services require it. The certificate in `locals/common/dev` is only for `127.0.0.1`, and your browser doesn't trust it: accept the warning.

To get rid of the warning, make your own with [mkcert](https://github.com/FiloSottile/mkcert):

```sh
mkcert -install
cd locals/common/dev
mkcert -cert-file localcert.pem -key-file localcert-key.pem 127.0.0.1
git update-index --skip-worktree localcert.pem localcert-key.pem
```

The last line keeps your certificate out of your commits. Never trust a certificate authority that came with a repository.

Node doesn't trust these certificates either, so the `dev` scripts turn off its check through `locals/common/dev/tls.env`. `build` and `deploy` always verify.

### On Cloudflare's runtime

`pnpm run dev:worker` runs the backend in Cloudflare's local runtime. It builds the backend itself. First copy `.dev.vars.example` to `.dev.vars` and set its two secrets, each with another `openssl rand -hex 32`.

- **Only the API**, with the frontend's dev server:
  1. In `.dev.vars`, change port 3450 to 3300. In `apps/frontend/.env.dev.local`, set `NUXT_PUBLIC_BACKEND_URL=https://127.0.0.1:3450`.
  2. Run `mkdir -p apps/frontend/.output/public`, which Wrangler expects to exist.
  3. Run `pnpm run dev:worker` and, in another terminal, `pnpm run dev:noConvex`. Open <https://127.0.0.1:3300>.
- **The built site too:** run `pnpm -F=frontend build:workerdLocal`, again after each change to the frontend, then `pnpm run dev:worker`. Open <https://127.0.0.1:3450>. Its addresses are in `apps/frontend/.env.workerd.dev`.

### On AWS Lambda

`pnpm run devSST` downloads [SST](https://sst.dev/) and runs the backend in your AWS account, live, with the frontend on your machine. This setup has not been tried on a real account yet.

### Two copies at once

A dev server stops if its port is taken, for example by a second checkout. Give one of them other ports, in these files that git ignores:

- `apps/frontend/.env.dev.local`: `NUXT_PUBLIC_FRONTEND_URL=https://127.0.0.1:3310` and `NUXT_PUBLIC_BACKEND_URL=https://127.0.0.1:3410`. The site runs on the port of its address.
- `apps/frontend-second/.env.dev.local`: the same with 3311.
- `apps/backend/.env.dev.local`: `APP_DEV_port=3410` and `FRONTEND_URL=https://127.0.0.1:3310`. For sign-in, also `WORKOS_REDIRECT_URI`, and add that address in the WorkOS dashboard.

For the browser tests, start these servers first and set `E2E_BASE_URL=https://127.0.0.1:3310`: otherwise they use whatever runs on 3300 and 3400.

## Tests

- Tests are Vitest, one setup per package. The backend's call the real app with `app.request()`.
- Frontend tests can't use Nuxt's auto-imports or `useRuntimeConfig`, so put logic to test in plain functions.
- `pnpm -F=frontend test:e2e` runs Playwright, with your running dev servers or its own. It is not part of `check`, but CI runs it. The chat test is skipped if the dev server runs without Convex. To test a deployed site, set `E2E_BASE_URL`. Install its browser once with `pnpm -F=frontend exec playwright install chromium`.
- `expectAccessible(page)` from `apps/frontend/e2e/axe.ts` checks a page with [axe](https://github.com/dequelabs/axe-core) against WCAG 2.2 AA. The tests do this for each page in light and dark colors: add yours to `accessibility.spec.ts`.
- `pnpm -F=frontend test:e2e:account` signs in for real and tests what an account keeps, with your running `dev:auth` or servers of its own. Stop other dev servers first. It adds the test's AI provider to Convex as `CHAT_PRIVATE_PROVIDER_ORIGINS`; if `dev:auth` runs already, set that to `http://127.0.0.1:4199` yourself.
- `pnpm -F=backend with-services test` tests against real databases: see [Database and storage](../apps/backend/README.md#database-and-storage).

## Turborepo

Turborepo runs the tasks and skips what didn't change. `turbo.json` explains its less obvious entries. A package without a script for a task is skipped, so a new one only needs the scripts it uses.

Turbo caches successful `test` and `test:fast` runs separately. In the apps and Nuxt layers, Vitest records imports during both runs. On a fast run it reruns failed tests, tests without records and tests whose dependencies changed. Other packages run their usual tests.

Use `pnpm run check` before pushing. Import tracking can miss files read from disk, subprocesses and configuration changes. For a fresh test run without Turbo cache reads, use `pnpm exec turbo run test --force`.

To share the cache between machines, use Vercel (`pnpm exec turbo login`, then `pnpm exec turbo link`) or [a server of your own](https://turborepo.dev/docs/core-concepts/remote-caching#self-hosting).

## CI

All workflows are in `.github/workflows/`.

| Workflow | Runs | Does |
| --- | --- | --- |
| `quickcheck.yml` | Pushes and pull requests to `main` | `pnpm run check`, the backend's tests against real databases, and the browser tests, one of them with [local sign-in](#local-sign-in). If those fail, their report with traces is in the run's artifacts |
| `init.yml` | The same | Makes a project with `pnpm run init` in each variant, then checks and builds it |
| `docker.yml` | The same | Builds the image and checks the running container. Publishes nothing |
| `frontend-to-gh-pages.yml` | By hand | Checks, then publishes the site. Uncomment its `push` block to automate it |
| `release.yml` | By hand | [Releases one package](../packages/README.md#release-a-package) |

`renovate.json` does nothing until you install the [Renovate app](https://github.com/apps/renovate) on your repository.

## Update from the template

`.template.json` names the template and holds the version this project has and the answers it was made with. A branch `template` keeps what the template alone makes of these answers. That way Git can tell your changes from the template's.

1. Once: start the branch at the commit that added `.template.json`. That commit must not contain changes of your own.

   ```sh
   git branch template $(git log -1 --diff-filter=A --format=%h -- .template.json)
   ```

   Then push it. In another clone, start from the pushed one: `git branch -f template origin/template`.

2. Commit your work. Then make the new version in a folder beside the project, with the template's address from `.template.json`. `main` can also be a release, like `v6.2.0`.

   ```sh
   git fetch <address> main
   git worktree add --detach ../template-update FETCH_HEAD
   cd ../template-update
   node scripts/init.mjs --from ../my-app/.template.json
   git symbolic-ref HEAD refs/heads/template
   git add -A
   git commit --no-verify -m "chore: update the template"
   ```

3. Merge it:

   ```sh
   cd ../my-app
   git worktree remove --force ../template-update
   git merge template
   pnpm install
   pnpm run check
   ```

Expect conflicts where you and the template changed the same lines, and in parts that you removed:

- Files you deleted: delete them again with `git rm`, then run `node scripts/workspace-yaml.mjs`.
- `pnpm-lock.yaml`: keep yours with `git checkout --ours pnpm-lock.yaml`. `pnpm install` updates it.

To leave files or folders out of updates, because you deleted them or they are now all yours, add them to `.template.json` before step 2:

```json
{
  "skip": [
    "packages/sample-npm",
    "Cargo.toml"
  ]
}
```

Push `main` and `template`. Never squash the merge: the next update would repeat its conflicts.

## Removing parts

Delete the folder, then what refers to it. Then run `node scripts/workspace-yaml.mjs`, which removes versions that nothing uses any more, `pnpm install` and `pnpm run check`. Search for the name of what you removed to find leftovers.

- **AI chat**: `node scripts/remove-chat.mjs`. Do this before you remove `frontend` or `backend-convex`.
- **The sample routes** (`/api/dummy`): see [Removing the samples](../apps/backend/README.md#removing-the-samples).
- **`apps/frontend-second`**: no code refers to it, only docs and port 3301 in `.devcontainer`.
- **`packages/*`**: first [Rust](../packages/README.md#remove-a-sample). Then also `packages/*` in `pnpm-workspace.yaml`, `.github/workflows/release.yml`, `scripts/release-target.mjs`, `scripts/verify-release.mjs` with its call in the root `check` script, the root scripts `repo-release` and `release:check`, and the root dependencies `repo-release`, `publint` and `semver`.
- **Rust**, or a sample package: see [Remove a sample](../packages/README.md#remove-a-sample).
- **`apps/backend-convex`**:
  - `apps/backend`: `src/providers/baas`, `src/api/dummy/convexTasks.ts` and their uses in `src/api/$.ts`, `src/api/dummy/hello.ts`, `src/dev.ts`, and `test/convexTasks.test.ts`.
  - The root script `dev:auth`: remove its first command, up to `&&`.
  - `apps/frontend`: `ConvexIntegrationTest.vue` with its use in `pages/test.vue` and `test/tasks-form.test.ts`, and `getConvexEnvs` in `nuxt.config.ts`.
  - `locals/nuxt-layer-common`: `app/plugins/initConvex.ts`, `app/utils/convex.ts`, `test/convex-auth.test.ts` and the `convex*` entries in `nuxt.config.ts`. `token` in `app/plugins/auth.ts` is only for Convex.
  - Everywhere: the `backend-convex` and `convex*` dependencies, the `tsconfig.json` references, the `*CONVEX*` variables in `.env*`, `.dev.vars.example`, `Dockerfile`, `sst.config.ts`, `wrangler.jsonc` and `apps/frontend/playwright.config.ts`, its block and ignored files in `eslint.config.js`, and the `dev:noConvex` and `deploy:convex` scripts.
- **`apps/backend`**: `app/plugins/rpcApi.ts`, `app/plugins/auth.ts`, `app/middleware/signed-in.ts`, `server/`, their tests and their uses in `locals/nuxt-layer-common`; the demo calls in the frontends' pages; `main`, `build` and the variables in `wrangler.jsonc`; `.dev.vars.example`; `sst.config.ts`; `Dockerfile` with `docker.yml`; the `build:server` script; the `services` job in `quickcheck.yml`; the backend in `apps/frontend/playwright.config.ts`; and its blocks in `eslint.config.js`.
- **`apps/frontend`**: the root `uno.config.ts`, the `.nuxt/eslint.config.mjs` import in `eslint.config.js` (use another Nuxt app's, or drop the wrapper), `assets` in `wrangler.jsonc`, `frontend-to-gh-pages.yml`, the `browser` job in `quickcheck.yml`, and its parts of `Dockerfile`, `docker.yml`, `sst.config.ts`, `apps/backend/scripts/server-version.mjs` and the `build:server` and `devSST` scripts. Without any frontend, also `locals/nuxt-layer-common` and `locals/common-vue`.
- **AWS**: `sst.config.ts`, `.env.sst` and the `devSST` and `deploy:aws` scripts. If nothing else runs on Lambda, also `apps/backend/src/aws.ts` with its entry in `tsdown.config.ts`, and `hono-adapter-aws-lambda` with its uses in `src/`.
- **Container image**: `Dockerfile`, `.dockerignore` and `docker.yml`.
