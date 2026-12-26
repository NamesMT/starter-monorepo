# Deploy

The site and the API share one HTTPS address, on every host except a static one. Do steps 1 to 3 once, then open your host in step 4.

## 1. Your address

Canonical links and social images contain it, so set it before you build:

* In [`apps/frontend/.env.prod`](../apps/frontend/.env.prod), set `NUXT_PUBLIC_FRONTEND_URL` and `NUXT_PUBLIC_BACKEND_URL`. The steps for AWS, your own server and containers do this for you.
* For Cloudflare, also set `FRONTEND_URL` and `WORKOS_REDIRECT_URI` in [`wrangler.jsonc`](../wrangler.jsonc). `CONVEX_URL` there stays empty without Convex.
* `pnpm run init` with your address does both, and removes the template's own Convex address.

## 2. Two cookie secrets

The API answers 500 without `COOKIE_STATE_SECRET` and `AUTH_COOKIE_SECRET`. They need at least 32 characters and must differ: run `openssl rand -hex 32` for each. Changing one signs people out.

## 3. Optional features

Everything else works without them.

<details>
<summary><h3>Sign-in with WorkOS</h3></summary>

1. Give the API `WORKOS_CLIENT_ID`, `WORKOS_API_KEY` (a secret) and `WORKOS_REDIRECT_URI`, which is your address plus `/api/auth/callback`.
2. In the WorkOS dashboard, add that redirect URI, and your address as the sign-out URI.

</details>

<details>
<summary><h3>Convex</h3></summary>

> ⚠️ An hourly job empties the demo's task list: delete `clear tasks table` in [`convex/crons.ts`](../apps/backend-convex/convex/crons.ts) before you use that table.

1. Do the [first run](../apps/backend-convex/README.md#first-run) with a Convex account, then set the same variables for production: add `--prod` to the command there, with your own WorkOS client if you use sign-in.
2. Run `pnpm run deploy:convex`. It prints the production address.
3. Set that address as `NUXT_PUBLIC_CONVEX_URL` for the frontend build (`apps/frontend/.env.prod`) and as `CONVEX_URL` for the API.

When both change, deploy Convex before the site. Nothing else deploys it, unless you set that up as in the Cloudflare block.

</details>

## 4. Your host

Open the one you use.

<details>
<summary><h3>Cloudflare Workers</h3></summary>

[`wrangler.jsonc`](../wrangler.jsonc) deploys the site and the API together. Settings of the API go in its `vars`, secrets do not.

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
2. Set the build command to `pnpm run check && pnpm run build --filter=frontend`, so that a failing test stops the deploy. Keep the deploy command `npx wrangler deploy`.
3. Add the secrets under **Settings → Variables and Secrets**, with the type **Secret**. The next deploy deletes plain ones.
4. Turn on **Settings → Build → Build cache**, so that open pages keep working after a deploy. Cloudflare empties it after 7 days without a build. If a build ever fails on these files, clear the cache there.

With Convex, use this build command instead. It deploys Convex after the checks and the build, and before the site:

```sh
cd apps/backend-convex && npx convex deploy -y --cmd "cd ../.. && pnpm run check && pnpm run build --filter=frontend" --cmd-url-env-var-name NUXT_PUBLIC_CONVEX_URL
```

It needs a production deploy key from the Convex dashboard as the build secret `CONVEX_DEPLOY_KEY`. Turn off builds for other branches: they would use the same command.

</details>

<details>
<summary><h3>AWS (CloudFront, S3 and Lambda)</h3></summary>

[`sst.config.ts`](../sst.config.ts) puts everything behind one CloudFront address and creates the cookie secrets.

> Not yet tried on a real AWS account: only checked against SST's types and with a simulated AWS.

1. [Set up AWS credentials](https://sst.dev/docs/iam-credentials/) on your machine.
2. Optional: put `AWS_DOMAIN=app.example.com` and the API's settings and secrets in `apps/backend/.env.prod.local`, which git ignores. The domain has to be in Route 53, or see [SST's guide](https://sst.dev/docs/custom-domains/). `WORKOS_REDIRECT_URI` is set for you.
3. Run `pnpm run deploy:aws`. It prints the address.

Only the site's own client can send data to the API. For webhooks and other clients, set `protection` to `oac-with-edge-signing` in `sst.config.ts`.

</details>

<details>
<summary><h3>Your own server</h3></summary>

[home-hosted](https://github.com/NamesMT/home-hosted) runs the app, restarts it, updates it and gives it HTTPS. You need Node 24.15 or newer (not 25), pnpm, git, about 2 GB of free memory for the build, and a domain that points to the server.

```sh
npm install -g home-hosted
hh up # prints how to sign in to its panel

git clone <your repository> app && cd app
url=https://app.example.com
hh add app --port 3000 --autostart --cwd "$PWD" \
  --secret-env COOKIE_STATE_SECRET,AUTH_COOKIE_SECRET,WORKOS_API_KEY \
  --patch - -- node .server/current.mjs <<JSON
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
      { "command": "pnpm", "args": ["run", "build:server"], "timeoutMs": 900000 }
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
* **Update:** `hh deploy app`. The running server keeps its own copy of the site until the new version is built, and stays if a step fails. The switch is a restart, during which new requests fail: about 0.2 seconds on our test machine, and up to 5 more while a slow request finishes.
* **Go back:** `.server/current.mjs` starts the newest version. It says how to return to the one before.
* **More settings:** `hh edit app --set env.NAME=value`, and `hh secret set app WORKOS_API_KEY` for that secret. Then `hh restart app`, or `hh deploy app` after changing a `NUXT_PUBLIC_*` value.

Without home-hosted: the app is a plain Node server, so any process manager and HTTPS proxy work. Set your address as in step 1 and build with `pnpm run build:server`. Then run `pnpm -F=backend start` with `FRONTEND_URL` and the two secrets in its environment, because it reads no `.env` files. `PORT` is 3000 unless you set it. To update, build again and restart it.

</details>

<details>
<summary><h3>Container image</h3></summary>

For hosts that run containers and add HTTPS themselves. The image holds the site and the API, on port 3000.

> Not yet tried on such a host. [`docker.yml`](../.github/workflows/docker.yml) builds the image and checks the running container on every push to `main`.

```sh
url=https://app.example.com
docker build -t app --build-arg NUXT_PUBLIC_FRONTEND_URL=$url --build-arg NUXT_PUBLIC_BACKEND_URL=$url .
docker run -p 3000:3000 -e FRONTEND_URL=$url -e COOKIE_STATE_SECRET=... -e AUTH_COOKIE_SECRET=... app
```

The same image also works at another address, such as staging: the site calls the API where it was opened. Set `FRONTEND_URL` there, and `WORKOS_REDIRECT_URI` for sign-in. Canonical links, social images and `NUXT_PUBLIC_CONVEX_URL` keep the values of the build.

An image only holds the files of its own build, so pages that were open during an update may have to reload.

</details>

<details>
<summary><h3>Static host for the site, API elsewhere</h3></summary>

1. Deploy the API with one of the ways above, but set its `FRONTEND_URL` to the address of the site.
2. In `apps/frontend/.env.prod`, set `NUXT_PUBLIC_FRONTEND_URL` to the address of the site and `NUXT_PUBLIC_BACKEND_URL` to that of the API.
3. Run `pnpm run build --filter=frontend` and upload `apps/frontend/.output/public`.
4. Let the host answer unknown paths with `404.html`, and follow `_headers` and `_redirects` if it does not read them.

Sign-in only works when both share a domain, like `app.example.com` and `api.example.com`.

For **GitHub Pages**, run the [included workflow](../.github/workflows/frontend-to-gh-pages.yml) instead of steps 2 to 4. First choose **GitHub Actions** under **Settings → Pages → Source**. The site has to be at the root of its address, so use a custom domain or a `<user>.github.io` repository. The workflow takes the addresses from the repository's variables `NUXT_PUBLIC_FRONTEND_URL`, `NUXT_PUBLIC_BACKEND_URL` and, for Convex, `NUXT_PUBLIC_CONVEX_URL`.

</details>

## 5. Check it

Run `curl https://YOUR_ADDRESS/api/auth/authState`. It answers `{"configured":false,"userAuth":null,"tokens":null}`, with `true` once sign-in is set up. `Invalid session configuration` means that a cookie secret is missing, too short, or the same as the other.

## 6. After the first deploy

**Postgres migrations:** no deploy applies them. Run `pnpm -F=backend db:migrate:prod` ([settings](../apps/backend/README.md#database-and-storage)) before you deploy code that needs one. The version still running then uses the new tables too, so add columns first, and remove or rename old ones in a later deploy.

**Go back to an earlier version:** this changes only the site and the API. The database and Convex's functions stay as they are, so the older code has to work with them. Also revert the commit, or the next deploy brings the problem back.
* Cloudflare: `pnpm exec wrangler rollback` ([what it does](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/)).
* Your own server: "Go back" [in its block](#4-your-host).
* Containers: start the image before, so give each build its own tag.
* AWS and static hosts: deploy the earlier commit again.

**Backups:** set them up before you have real users, and try restoring one.
* Convex: [backups in its dashboard](https://docs.convex.dev/database/backup-restore), or `pnpm -F=backend-convex exec convex export --prod --include-file-storage --path ~/convex-backup.zip`.
* Postgres: those of its host, or [`pg_dump`](https://www.postgresql.org/docs/current/backup-dump.html).
* DynamoDB: [point-in-time recovery](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Point-in-time-recovery.html), which is off until you turn it on.
