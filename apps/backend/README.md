# backend

**backend** is the main backend/API server for the project, powered by [Hono🔥](https://hono.dev/)

## Cookie secrets

`COOKIE_STATE_SECRET` signs general sessions and `AUTH_COOKIE_SECRET` those of signed-in users. For production, see [Deploy](../../README.md#deploy).

The Node development server generates temporary keys at startup. To keep sessions across restarts, put both keys in the ignored `apps/backend/.env.dev.local`.

## Features
- Easy cross-function calls / Lambda triggers support with [hono-adapter-aws-lambda](https://github.com/NamesMT/hono-adapter-aws-lambda), in [`aws.ts`](./src/aws.ts).
- [RPC](https://hono.dev/docs/guides/rpc) & [OpenAPI](https://github.com/rhinobase/hono-openapi): You can access the OpenAPI spec and Scalar UI under the public prefix, at: https://127.0.0.1:3400/api/openapi/ui.
- Shared i18n with monorepo via [`@local/locales`](../../locals/locales/README.md) (using [@i18n-micro/core](./src/helpers/i18n.ts)).
- [Arktype](https://arktype.io/) validation setup, precompiled by the build with [`@ark/aot`](https://arktype.io/docs/precompile).
- Cookie session management with [hono-cookie-state](https://github.com/NamesMT/hono-cookie-state), set up in [`app.ts`](./src/app.ts).
- Multi-platform support, one codebase that works for Node, Cloudflare Workers, AWS Lambda, and more.
- Providers are created when a route first needs them, sample providers include:
  - WorkOS AuthKit
  - Convex
  - grammY telegram bot. Its sample routes refuse every request until `GRAMMY_MAIN_TOKEN`, `GRAMMY_MAIN_WEBHOOK_SECRET_TOKEN` and `DUMMY_GRAMMY_API_KEY` are set.
- And more minor goodies!

*You can view the OpenAPI UI live demo [HERE](https://starter-monorepo.isthe.top/api/openapi/ui).*

## Structuring cookbook:
### Root level:
Things like 3rd party APIs, DBs, Storages connectors, etc, should be placed in `#src/providers` folder, grouped by their purpose if possible, e.g: `#src/providers/auth/workos-main.ts`, `#src/providers/db/neon-main.ts`.

Things that interact with `#src/providers` should be placed in `#src/services` folder. (like an `user` service)

Other globally reuseable code should be placed in `#src/helpers` folder. (like `error`, `i18n` utils)

Locally reusable code should be placed in the same folder as the file that uses it, its name should be its usable scope, suffixing the file name with `.helper`, e.g: `/api/dummy/hello.helper.ts`, `/api/$.helper.ts`.

#### `api` folder:
The idea of the api folder is to mirrors the actual api url path if possible, i.e: an API endpoint at `://example.com/api/dummy/hello` should be placed in `/src/api/dummy/hello.ts`.

The root app entry of the backend is `/src/app.ts`. (*app entry means an Hono app instance*)

If an api prefix requires some common middlewares applied, then it should defines a main app entry as `$.ts` file at the prefix that the middleware applies, routes of this prefix will now be managed by this `$.ts` (called main app entry), instead of the root app entry, e.g: `/api/auth/$.ts`.

Root and main app entries will not define any routes but to manage middlewares and which routes are enabled (in other words, the app entries should only `.use` middlewares and `.route` routes).

If a folder prefix already exists and you need to define routes for the current folder path without any suffix route, use `$$.ts` for the file name, do not define a file with the same name as the folder on the parent, i.e: do `/api/dummy/$$.ts` instead of `/api/dummy.ts`.

Again, the recommended structure is to mirror the api url path, but, if for some reason like migrating an old app over that have multiple routes defined in the same file, you should create a `$.routes.ts` for multiple routes declaration in one file, e.g: `/api/auth/$.routes.ts`.

#### Hono `app` export naming conventions:
* Root and main app entries (app.ts, $.ts) should be named as: `<Name>App`, and it should only `.route` other instances or `.use` middlewares, do not define routes on the `App` instance.
* For other app entries, a.k.a routes defines, it should be named as: `<Name>Route`, i.e: `/api/dummy/hello.ts` should be named as `dummyHelloRoute`/`helloRoute`.

## Notes & Guides

### Running on Node

`pnpm run build --filter=frontend --filter=backend`, then `pnpm -F=backend start`. [`node.ts`](./src/node.ts) serves the API and the built `frontend` over HTTP on `PORT` (3000 by default) and `HOST` (every address by default), and reads its settings from the environment, not from `.env` files. Without a built `frontend` it serves the API only.

It needs no `node_modules`, only `apps/backend/dist/server` and `apps/frontend/.output/public` at these paths. It follows the frontend's `_headers` and `_redirects`, of which it supports `*`, `! Name` and rewrites with status 200.
