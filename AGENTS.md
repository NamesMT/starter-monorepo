# AGENTS.md

A pnpm workspace built by Turborepo: Nuxt sites, a Hono API, an optional Convex backend and npm packages.
How the parts fit together: [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md). Local setups, CI, removing parts and updates from the template: [`docs/WORKFLOWS.md`](./docs/WORKFLOWS.md). Hosting: [`docs/DEPLOY.md`](./docs/DEPLOY.md).
AI chat, its tradeoffs and limits: [`docs/CHAT.md`](./docs/CHAT.md).

## Commands

```sh
pnpm install
pnpm run dev:noConvex # sites and API: the usual choice when not touching chat
pnpm run dev          # the same with Convex, after its first run (apps/backend-convex/README.md)
pnpm run dev:auth     # the same, with sign-in and no account: docs/WORKFLOWS.md#local-sign-in
pnpm run lint:fix     # fix what ESLint can fix, everywhere
pnpm run quickcheck   # lint and types
pnpm run check:fast   # lint, types and affected tests during development
pnpm run test:fast    # affected tests only
pnpm run check        # also tests: CI and releases run this
pnpm -F=<package> test # one package; also lint, test:types, test:watch, build
```

Dev addresses, all `https://127.0.0.1` with a self-signed certificate: `frontend` 3300, `frontend-second` 3301, `backend` 3400, Cloudflare's local runtime 3450.

## Structure

- `apps/*`: private apps. `frontend` and `frontend-second` (Nuxt 4, static files), `backend` (Hono), `backend-convex` (Convex).
- `packages/*`: published to npm.
- `locals/*`: shared, never published, used as `"@local/<name>": "workspace:*"` and imported by source path.
  - `common` (plain TypeScript), `common-vue` (Vue components), `locales` (translations), `tsconfig`
  - `nuxt-layer-common`: modules, UI kit and plugins of every frontend. Read [its README](./locals/nuxt-layer-common/README.md) before you change it.
  - `nuxt-layer-chat`: AI chat. Nothing outside it and `apps/backend-convex/chat` may import from it, so that it stays removable.
- `scripts/*`: `release-target.mjs` checks a release before it runs, `verify-release.mjs` tests that.
  - `init.mjs` makes a new project from the template, with the files in `scripts/init/`.
  - `workspace-yaml.mjs` removes versions from the catalog that nothing uses any more.
  - `remove-chat.mjs` removes AI chat. It edits files by their exact text, so change it together with them.

## Common changes

**An API route**

1. Create the file that mirrors its address, like `apps/backend/src/api/ping.ts` for `/api/ping`:

   ```ts
   import { type } from 'arktype'
   import { describeRoute, resolver } from 'hono-openapi'
   import { appFactory } from '#src/helpers/factory.js'

   export const pingRoute = appFactory.createApp()
     .get(
       '',
       describeRoute({
         summary: 'Answer a ping',
         description: 'Shows that the API runs. Public.',
         tags: ['Status'],
         responses: {
           200: {
             description: 'The answer',
             content: {
               'application/json': {
                 schema: resolver(type({ pong: 'boolean' })),
               },
             },
           },
         },
       }),
       c => c.json({ pong: true }),
     )
   ```

2. Register it in `apps/backend/src/api/$.ts`: `.route('/ping', pingRoute)`.
3. Call it from a page: `useQuery({ queryKey: ['ping'], queryFn: () => hcParse($apiClient.api.ping.$get()) })`, with `$apiClient` from `useNuxtApp()`. Both functions are auto-imported.
4. Test it in `apps/backend/test/`: `import { app } from '#src/app.js'`, then `await app.request('/api/ping')`. `vitest.config.ts` sets the cookie secrets.

Validate input with `customArktypeValidator`, require sign-in with `checkAuth()`: the sample `api/dummy/postgres.ts` shows both.

**A page**

1. Create `apps/frontend/app/pages/about.vue` with `definePageMeta({ title: 'pages.about.title' })`. An optional `description` key is for search engines and link previews.
2. Add that key to `locals/locales/src/sheets/frontend/pages.about.csv`, in [every language](#translations).
3. For a link in the header, add `{ to: '/about', label: 'pages.about.title', needsConvex: false }` to `navLinks` in `apps/frontend/app/app.config.ts`.
4. If it needs sign-in, add `middleware: 'signed-in'` to its `definePageMeta`, and `'/about': { ssr: false }` to `routeRules` in `apps/frontend/nuxt.config.ts`. This only decides what is shown: check the data with `checkAuth()` or in Convex.

**A table**

- Postgres: add it to `apps/backend/src/providers/db/postgres-main.schema.ts`, run `pnpm -F=backend db:generate` and commit the migration. `pnpm -F=backend services` starts a local server and applies it. Query with `getPostgres(c)`.
- Convex: add it to `apps/backend-convex/convex/schema.ts` and its functions to a file beside it. A running `convex dev` updates `convex/_generated`; commit that too.

**An npm package:** see [`packages/README.md`](./packages/README.md#add-a-package). **Rust or another programming language:** see [Another language](./packages/README.md#another-language). **A language of the sites:** see [`locals/locales/README.md`](./locals/locales/README.md).

**A UI component:** `pnpm -F=@local/nuxt-layer-common shad-add <name>`, never from an app.

## Translations

Write them directly in the sheets in `locals/locales/src/sheets/`:

- Use the [sheet naming rules](locals/locales/README.md) to find or create the file for a key prefix.
- Fill every language when you add a text. An empty cell shows English.
- When you change the English, update the other languages or empty them, so that no outdated translation stays.
- Keep `{placeholders}` and product names unchanged.
- Read the `Description` column and nearby texts for context and tone.

## Conventions

- Versions of dependencies are in the catalog of `pnpm-workspace.yaml`; packages use `"catalog:"`. Restart the dev server after changing one.
- Code that more than one app uses goes to `locals/*`.
- Backend: where files go and how they are named is in [its README](./apps/backend/README.md#where-code-goes). `app.ts` and `$.ts` only register middleware and routes.
- Frontend: use the theme's roles (`bg-card`, `text-muted-foreground`, ...) and the layer's `kit-*` and `elevate-*` classes, not fixed colors like `gray-500`. Put what differs between build and browser in `<ClientOnly>`.
- Texts that visitors see go in the sheets, never in the code. `dist/` there is generated.
- Tests are Vitest, next to the source or in `test/`. Browser tests (`pnpm -F=frontend test:e2e`) are not part of `check`, but run in CI.
- Conventional commits: `type(scope): subject`. ESLint also formats, and sorts imports without blank lines between them.
- Releases are manual, one package at a time: never add a `push` trigger to `release.yml`. See [`packages/README.md`](./packages/README.md#release-a-package).
- Put temporary files outside the repository.

## How to work here

- **Check the callers first.** Search who uses what you change, and which tests name it. If the effect is unclear, say so.
- **Don't delete or overwrite what you have not read.**
- **Build what was asked.** Mention what else you notice, and let it be decided.
- **Fix the cause once.** One implementation and one check, not a copy per place.
- **Verify, and say how.** A new test counts once you broke what it guards and saw it fail. Where a stub can't answer, run the real thing.
- **Quote names, paths, versions and hashes from the source,** never from memory.
- **Test a stated blocker again** before you accept it.
- **Report** risks, assumptions and what you could not verify.

## Writing

- Comments say why, never what the line does, and tell no history: git has that.
- Docs change in the same commit as the code. State each fact in one place and link to it. Short sentences, but keep every caveat.
- `README.md` and `docs/` are for people who use the project; long matter goes in `<details>`.
