# backend

**backend** is the main backend/API server for the project, powered by [Hono🔥](https://hono.dev/)

## Cookie secrets

Set `COOKIE_STATE_SECRET` for general sessions and `AUTH_COOKIE_SECRET` for authentication before deploying. Generate each separately with `openssl rand -hex 32`. The backend rejects missing, identical or short values (under 32 characters). Changing a key invalidates its existing cookies.

The Node development server generates temporary keys at startup. To keep sessions across restarts, put both keys in the ignored `apps/backend/.env.dev.local`. SST reads `apps/backend/.env.prod.local` or deployment environment variables. For Workers, use Wrangler secrets, and copy `.dev.vars.example` to the ignored `.dev.vars` for local ones. Keep secrets out of source control and frontend configuration.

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
  - Postgres, DynamoDB and S3-compatible storage, see [Database and storage](#database-and-storage).
- And more minor goodies!

*You can view the OpenAPI UI live demo [HERE](https://starter-monorepo.isthe.top/api/openapi/ui).*

## Structuring cookbook:
### Root level:
Things like 3rd party APIs, DBs, Storages connectors, etc, should be placed in `#src/providers` folder, grouped by their purpose if possible, e.g: `#src/providers/auth/workos-main.ts`, `#src/providers/db/postgres-main.ts`.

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

`pnpm -F=backend build`, then `pnpm -F=backend start`. It serves the API only, over HTTP on `PORT` (3000 by default), and reads its settings from the environment, not from `.env` files. `dist/server` needs no `node_modules`.

### Database and storage

Three independent samples, each for the signed-in user's own data. Without their settings they answer 503 and name what is missing. All settings are listed in [`.env`](./.env).

| Sample | Files | Works with |
| --- | --- | --- |
| `/api/dummy/postgres`: notes | `providers/db/postgres-main*.ts`, `api/dummy/postgres*.ts`, `test/postgres.test.ts`, `migrations/`, `drizzle.config.ts` | Any Postgres, through [Drizzle](https://orm.drizzle.team/) |
| `/api/dummy/dynamo`: the same notes | `providers/db/dynamo-main.ts`, `api/dummy/dynamo.ts`, `test/dynamo.test.ts`, `scripts/dynamo-table.ts` | AWS DynamoDB |
| `/api/dummy/storage`: files | `providers/storage/s3-main.ts`, `api/dummy/storage.ts`, `test/storage.test.ts` | AWS S3, Cloudflare R2, or a server of your own such as [Garage](https://garagehq.deuxfleurs.fr/) |

To remove one, delete its files, its line in [`api/$.ts`](./src/api/$.ts), its service in `compose.yaml`, its scripts and dependencies in `package.json`, and its settings (search the repository for `POSTGRES`, `HYPERDRIVE`, `DYNAMO` or `S3_MAIN`). Its dependencies are also listed in the catalog of `pnpm-workspace.yaml`. DynamoDB and storage share `aws4fetch`.

**Which one, by host:**

| Host | Database | Storage |
| --- | --- | --- |
| AWS Lambda (SST) | DynamoDB: `DYNAMO_MAIN_CREATE=true` creates the table. For Postgres, put a pooler in front: every running instance holds a connection. | S3: `S3_MAIN_CREATE=true` creates the bucket |
| Cloudflare Workers | Postgres through [Hyperdrive](https://developers.cloudflare.com/hyperdrive/), see [`wrangler.jsonc`](../../wrangler.jsonc) | R2, with an [R2 API token](https://developers.cloudflare.com/r2/api/tokens/) |
| Your own server | Postgres | Any S3-compatible server |

On Lambda the function's own permissions are used, so there are no keys to store. Elsewhere DynamoDB and S3 need an access key: give it only the actions listed in [`sst.config.ts`](../../sst.config.ts).

<details>
<summary>What is free (checked on 2026-12-25)</summary>

- [**DynamoDB**](https://aws.amazon.com/dynamodb/pricing/provisioned/): 25 GB, 25 read units and 25 write units, every month and without an end date. Only for provisioned capacity, which the sample uses with 5 units of each; requests beyond them are refused, not billed. Saving a note of up to 1 KB costs 4 write units, so about one a second.
- **A new AWS account** starts on the Free plan, which ends after 6 months or when its credits are used up, and then [the account closes](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html). Upgrade to the Paid plan to keep it: the free amounts of DynamoDB stay.
- [**S3**](https://aws.amazon.com/s3/pricing/): new accounts only get credits.
- [**R2**](https://developers.cloudflare.com/r2/pricing/): 10 GB, 1 million writes and 10 million reads a month, and free downloads.
- [**Hyperdrive**](https://developers.cloudflare.com/hyperdrive/platform/pricing/): 100,000 queries a day on the free Workers plan. The Postgres server behind it is yours to find.

</details>

**Locally**, with Docker: `pnpm -F=backend services` starts all three, applies the migrations and creates the table. Copy the lines of [`.env.services`](./.env.services) into `.env.dev.local` to use them in development. `pnpm -F=backend with-services test` tests against them, as CI does; `pnpm -F=backend test` skips those tests. Stop them with `docker compose -f apps/backend/compose.yaml down`, and add `-v` to delete their data.

**Before the first deployment**, with the settings in `.env.prod.local`:
- Postgres: `pnpm -F=backend db:migrate:prod`, and again after each new migration. Use the database's direct address, not a pooler's. After changing the schema, `pnpm -F=backend db:generate` writes the migration.
- DynamoDB without SST: `pnpm -F=backend dynamo:table:prod`, with a key that may also create tables.

Good to know:
- Postgres over the internet needs `?sslmode=verify-full` at the end of its address; without it the connection is not encrypted.
- Amazon RDS and Aurora sign with their own authority, which Node does not know: add `&sslrootcert=/var/runtime/ca-cert.pem` on Lambda, and elsewhere (also for `db:migrate:prod`) the path of the [downloaded certificates](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html). RDS Proxy doesn't need it.
- The limits are per account, and nothing limits how often an account writes or reads. Before anyone may sign up, add a rate limit (such as Cloudflare's rate limiting rules or AWS WAF) and a billing alarm.
- Uploads go through the backend and are limited to 4 MB, because Lambda takes no larger requests. For larger files, let the browser upload to a [presigned address](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), which `aws4fetch` can sign.
- Unused, the samples add about 70 KB (gzip) to the Worker and no measurable start time. About 59 KB of it is Postgres, which is loaded by its first request.
