# Architecture

## Parts

- `apps/*` are private applications, `packages/*` are published to npm, and `locals/*` is shared code that is never published.
- `apps/frontend` is the main Nuxt 4 app, `apps/frontend-second` a minimal one that shows how to add another. Both are built as static files with `nuxt generate`.
- `apps/backend` is the Hono API: sign-in, validation, OpenAPI, and samples for databases and storage.
- `apps/backend-convex` is an optional Convex backend. Only `pnpm run deploy:convex` deploys it.
  - Everything for AI chat is in its `chat/`.
- `packages/sample-npm` and `packages/sample-rust` are sample libraries in TypeScript and Rust. The command in `packages/sample-npm-depends` uses both, the Rust one as WebAssembly. The one in `packages/sample-rust-depends` is a Rust program.
- `locals/common` holds plain TypeScript helpers and types, and `dev/` the local certificate. `locals/common-vue` holds Vue components, `locals/locales` the translations, `locals/tsconfig` the TypeScript settings.
- `locals/nuxt-layer-common` is the [Nuxt layer](../locals/nuxt-layer-common/README.md) that every frontend extends.
- `locals/nuxt-layer-chat` is AI chat as a second layer, extended by `apps/frontend`: see [Chat](./CHAT.md).

What runs where:

| File | Deploys |
| --- | --- |
| `wrangler.jsonc` | The site and the API in one Cloudflare Worker. It builds the backend itself, but not the frontend |
| `sst.config.ts` | One CloudFront address: the site from S3, `/api` from Lambda |
| `Dockerfile` | Both in one Node server |
| `.github/workflows/frontend-to-gh-pages.yml` | Only the site |

## Where code goes

- Code that more than one app uses goes to `locals/*`.
- `locals/*` is imported by its source path (`@local/common/src/...`), without a build. `@local/common` declares almost no dependencies: the app provides what the files it imports need.
- Code for one app stays in that app. The backend's folders are described in [its README](../apps/backend/README.md#where-code-goes).

## Backend

- `src/app.ts` is the whole app, for every host. A request gets an id, then passes the log, CORS and, under `/api`, cache and security headers and the two cookie sessions, and then reaches its route. Pages load without the cookie secrets.
- Each host has its own entry: `src/dev.ts` (local HTTPS), `src/node.ts` (plain HTTP, also serves the built frontend), `src/aws.ts` (Lambda, and handlers for other AWS events). Workers use `src/app.ts` directly.
- **Sessions** are sealed cookies, so there is no session database. `checkAuth` refreshes a session's token and profile when it is due, so routes without it never wait for WorkOS. The cookie also remembers a few unfinished sign-ins, each with its page: when one can't finish, `/api/auth/callback` sends the person back there with `?signIn=failed`, and the site offers to try again.
- **Providers** are functions that create their client when a route needs it. `lazy()` keeps clients that hold no request state (WorkOS, DynamoDB, storage). Convex and grammY get a new one per call, because requests must not share them. `requireEnv` answers 503 and names the missing settings. Postgres keeps its pool, except on Workers, where a connection belongs to one request.
- **Validation** is ArkType through `customArktypeValidator`. The build and the tests precompile it with `@ark/aot`, so the parser is not shipped; `pnpm run dev` and SST don't. A Type built from runtime values fails the build unless it is marked `// @ark-runtime`.
- **Errors** thrown as `HTTPException` or as the `DetailedError` of `@namesmt/utils` keep their status and code. Any other answers `INTERNAL_ERROR` outside development, and only the server's log names the cause. That includes the error of another service read with Hono's `parseResponse`, whose class is also called `DetailedError`.
- **The log** has one line per request: its id, method, path, status and the time until the answer started. Errors have a line with the same id, which the caller gets as `X-Request-Id`; an id that comes with the request is kept, so anyone can choose it. The lines are JSON, and text in development. Queries and tokens are left out, but the host may log whole addresses itself. In a route, log with `logError(c, error)` instead of `console.error`.
- **Errors of the site** arrive at `POST /api/clientErrors` and are lines with `browser`: the route's pattern, the build and the browser. Anyone can send one, so treat them as hints. See `rateLimit` for how many are taken.
- **OpenAPI:** `describeRoute` documents a route. The spec is at `/api/openapi/spec.json`, its viewer at `/api/openapi/ui`.

## Frontend

- The layer brings the modules, the UI kit, layouts, plugins and the `/api` proxy for development. Where an app has a file of the same name or sets the same option, the app's wins; lists such as `css` and `modules` are joined, the layer's first.
- **Calling the API:** `$apiClient` is Hono's typed client. In development it goes through the proxy if both addresses have the same host name, as they do in production; `enableProxy` in the app config changes that. A built site whose `NUXT_PUBLIC_FRONTEND_URL` and `NUXT_PUBLIC_BACKEND_URL` are the same calls the API at the address it was opened at, so it also works as a preview; otherwise it calls `NUXT_PUBLIC_BACKEND_URL`. The client also sends the `x-amz-content-sha256` header that CloudFront needs in front of Lambda.
- **Prerendering:** every page is written to `.output/public` in the default language, with a Markdown copy. The visitor's language, a saved choice or else the browser's, is applied in the browser, so search engines only see the default one.
  - What differs between the build and the browser (dates, sign-in, saved settings) goes in `<ClientOnly>`. Await `$authReady` before anything that depends on being signed in. `$auth.configured` is `false` when the API has no sign-in.
  - Unknown addresses get `404.html` with status 404. A route that exists only in the browser needs `ssr: false` in `routeRules`, and a rule on the host that answers it with `200.html`.
- **Pages that need sign-in** have `definePageMeta({ middleware: 'signed-in' })`. It sends signed-out people to sign in and back to the same page. When the API can't tell who they are, it offers to try again instead. Add `ssr: false` for the page in `routeRules`: otherwise the build contains it, and everyone sees it until the API has answered. The middleware only decides what is shown, so the API has to check with `checkAuth()`, and Convex by itself.
- **Title and description** of a page are keys in its `definePageMeta({ title, description })`, which each layout applies with `usePageHead()`. Without a description, a page has the site's.
- **Server rendering:** `nuxt build` works in place of `nuxt generate`, but the session belongs to the API, and Nuxt's server doesn't know it. Sign-in then needs another solution. `NUXT_APP_SECRET`, which the logs mention, only matters for social images made by a server.
- **Errors that nothing caught** are sent to the API, at most 5 per page load and only by built sites (`plugins/reportErrors.client.ts`). Lost connections, missing pages and browser extensions are left out, and so are cookies, addresses and queries. The message itself is sent as it is, so don't put personal data in the errors you throw. Positions are those of the minified files; `sourcemap: { client: 'hidden' }` in `nuxt.config.ts` makes the maps, which are then public too. `reportErrors: false` in the app config turns it off.
- **Header links** are `navLinks` in the app config. A layer can add its own, as chat does.

## Translations

The sheets in `locals/locales/src/sheets/` are the only source; `dist/` is generated from them on install, in `dev` and in `build`. The backend bundles `dist/<locale>.json` and `dist/backend/`, the frontends read `dist/frontend/`, which contains the others' shared texts too. See [`@local/locales`](../locals/locales/README.md).
