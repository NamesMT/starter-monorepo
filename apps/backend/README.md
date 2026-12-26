# backend

The API, built with [Hono](https://hono.dev/). The same code runs on Node, Cloudflare Workers and AWS Lambda.

- Typed for the frontends through Hono's [RPC](https://hono.dev/docs/guides/rpc), and described by OpenAPI at <https://127.0.0.1:3400/api/openapi/ui>.
- Validation with [ArkType](https://arktype.io/), [precompiled](https://arktype.io/docs/precompile) by the build. To describe a route with a zod schema, first remove the aliases in [`tsdown.config.ts`](./tsdown.config.ts), or the built spec fails.
- Cookie sessions with [hono-cookie-state](https://github.com/NamesMT/hono-cookie-state), set up in [`app.ts`](./src/app.ts).
- Texts from [`@local/locales`](../../locals/locales/README.md), through [`i18n.ts`](./src/helpers/i18n.ts).
- Handlers for AWS events such as SQS go in [`aws.ts`](./src/aws.ts), with [hono-adapter-aws-lambda](https://github.com/NamesMT/hono-adapter-aws-lambda).

How it works inside: [Architecture](../../docs/ARCHITECTURE.md#backend).

## Settings

All settings are listed in [`.env`](./.env). For development, put yours in `.env.dev.local`, which git ignores. A route whose service is not set up answers 503 with a code such as `CONVEX_NOT_CONFIGURED`, and names what is missing.

- **Cookie secrets:** `COOKIE_STATE_SECRET` signs general sessions, `AUTH_COOKIE_SECRET` those of signed-in users. The development server makes up both at each start; set them to stay signed in across restarts. For production, see [Deploy](../../docs/DEPLOY.md).
- **Sign-in** needs `WORKOS_CLIENT_ID`, `WORKOS_API_KEY`, `WORKOS_REDIRECT_URI` and `FRONTEND_URL`. Without one of them its routes answer 503 `AUTH_NOT_CONFIGURED`, and the site's sign-in buttons are disabled and say so. `FRONTEND_URL` is only the origin, like `https://app.example.com`. `pnpm run dev:auth` needs none of them: see [Local sign-in](../../docs/WORKFLOWS.md#local-sign-in).
- **The Telegram samples** ([grammY](https://grammy.dev/)) need `GRAMMY_MAIN_TOKEN` and `GRAMMY_MAIN_WEBHOOK_SECRET_TOKEN`, and the one that sends messages also `DUMMY_GRAMMY_API_KEY`. Set `GRAMMY_MAIN_BOT_INFO` in production, or each update first asks Telegram for it.

## Where code goes

| Folder in `src` | Holds |
| --- | --- |
| `api/` | Routes. The path mirrors the address: `api/dummy/hello.ts` is `/api/dummy/hello` |
| `providers/` | Clients of other services, by purpose: `auth/`, `baas/`, `db/`, `storage/`, `telegram/` |
| `services/` | Logic that combines providers. Create it when you need it |
| `helpers/` | Code that is useful everywhere, like errors and translations |

Code that belongs to one file sits beside it, with the suffix `.helper`: `api/dummy/hello.helper.ts`.

Special file names in `api/`:

| File | Holds |
| --- | --- |
| `$.ts` | The folder's app, when its routes share middleware: `api/auth/$.ts`. Like `app.ts`, it only has `.use` and `.route`, and its export is named `<Name>App` |
| `$$.ts` | The route of the folder's own address: `api/$$.ts` instead of `api.ts` |
| `$.routes.ts` | Several routes in one file |

Routes are named `<Name>Route`, like `dummyHelloRoute`. [AGENTS.md](../../AGENTS.md#common-changes) shows how to add one.

## Running on Node

`pnpm run build:server`, then `pnpm -F=backend start`. [`node.ts`](./src/node.ts) serves the API and the built `frontend` over HTTP on `PORT` (3000 by default) and `HOST` (every address by default), and reads its settings from the environment, not from `.env` files. Without a built `frontend` it serves the API only.

It needs no `node_modules`, only `apps/backend/dist/server` and `apps/frontend/.output/public` at these paths. `build:server` copies both to a folder of their own in `.server/`, so you can build while the server runs, and `start` runs the newest copy. That server deletes the copies older than the one before it. It follows the frontend's `_headers` and `_redirects`, of which it supports `*`, `! Name` and rewrites with status 200.

## Database and storage

Three independent samples, each for the signed-in user's own data.

| Sample | Files | Works with |
| --- | --- | --- |
| `/api/dummy/postgres`: notes | `providers/db/postgres-main*.ts`, `api/dummy/postgres*.ts`, `test/postgres*.test.ts`, `migrations/`, `drizzle.config.ts` | Any Postgres, through [Drizzle](https://orm.drizzle.team/) |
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
- Postgres: `pnpm -F=backend db:migrate:prod`, and again after each new migration. Use the database's direct address, not a pooler's. After changing the schema, `pnpm -F=backend db:generate` writes the migration; until then a test fails.
- DynamoDB without SST: `pnpm -F=backend dynamo:table:prod`, with a key that may also create tables.

Good to know:
- Postgres over the internet needs `?sslmode=verify-full` at the end of its address; without it the connection is not encrypted.
- Amazon RDS and Aurora sign with their own authority, which Node does not know: add `&sslrootcert=/var/runtime/ca-cert.pem` on Lambda, and elsewhere (also for `db:migrate:prod`) the path of the [downloaded certificates](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html). RDS Proxy doesn't need it.
- The limits are per account, and an account may send 60 requests a minute to each sample ([`rateLimit()`](./src/helpers/rate-limit.ts)). Before anyone may sign up, add a limit in front (such as Cloudflare's rate limiting rules or AWS WAF) and a billing alarm.
- Uploads go through the backend and are limited to 4 MB, because Lambda takes no larger requests. For larger files, let the browser upload to a [presigned address](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html), which `aws4fetch` can sign.
- Unused, the samples add about 70 KB (gzip) to the Worker and no measurable start time. About 59 KB of it is Postgres, which is loaded by its first request.

## Removing the samples

To remove everything under `/api/dummy`:

1. Delete `src/api/dummy`, its imports and routes in [`api/$.ts`](./src/api/$.ts), the `Examples` tag in [`openAPI.ts`](./src/openAPI.ts), and in `test/` the files named after a sample: `convexTasks`, `dynamo`, `grammy`, `greet`, `hello`, `postgres` and `storage`, each with `.test.ts`.
2. In `apps/frontend`, remove the two `dummy.hello` calls in `app/pages/index.vue` with what shows their answers, and `ConvexIntegrationTest.vue` with its use in `app/pages/test.vue` and `test/tasks-form.test.ts`. Let `e2e/smoke.spec.ts` ask `/api`, which answers `OK`, instead of `/api/dummy/hello`.
3. The clients in `src/providers` still work without the samples. Remove those you don't need: a database or the storage [as above](#database-and-storage), Telegram with `providers/telegram`, the `grammy` dependency and the `GRAMMY` settings, and Convex as in [Removing parts](../../docs/WORKFLOWS.md#removing-parts). Without any database or storage, also remove `compose.yaml`, `.env.services`, the `services` and `with-services` scripts, and the `services` job in `quickcheck.yml`.

If you keep Postgres, replace the sample's tables in `postgres-main.schema.ts` with yours and keep `test/postgres-migrations.test.ts`.

## Rate limit

`.use(rateLimit('name'))` after `checkAuth()` lets each user send 60 requests a minute to the routes behind it, then answers 429 with `Retry-After`. The samples that cost something use it. It dampens misuse; it is not an exact quota.

- **On Cloudflare** the [binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) in [`wrangler.jsonc`](../../wrangler.jsonc) counts, in each Cloudflare location by itself and only roughly: a burst spread over many connections can pass well above it.
- **Elsewhere** each process counts for itself and forgets on a restart. On Lambda every running instance is one, so the real limit is higher. For one limit across them, count in a shared store, or in front of the API.
- **Guests** are limited by address, and only on Cloudflare: elsewhere the address can be made up, or is a proxy's. Of the samples this only concerns `/api/dummy/convexTasks`. If your own proxy sets a header with the address, read it in `callerOf`, and make sure nobody can reach the API around the proxy.
