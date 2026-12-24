# starter-monorepo

Describe your project here.

## Develop

Needs [Node.js](https://nodejs.org/) 24 or newer and [pnpm](https://pnpm.io/).

```sh
pnpm install
pnpm run dev:noConvex # everything except Convex
pnpm run dev          # everything, after the first run of apps/backend-convex
pnpm run check        # lint, types and tests
pnpm run lint:fix     # fixes what ESLint can fix
pnpm run build
```

The site is at <https://127.0.0.1:3300>, the API at <https://127.0.0.1:3400>. Your browser warns about the local certificate: accept it.

- **Convex** asks a few questions once: see [First run](./apps/backend-convex/README.md#first-run).
- **Sign-in** needs the `WORKOS_*` keys. Copy `apps/backend/.env.dev` to `.env.dev.local` beside it, which git ignores, and set them there.

## Deploy

[`wrangler.jsonc`](./wrangler.jsonc) deploys the site and the API as one Cloudflare Worker.

1. Set your address in `wrangler.jsonc` and [`apps/frontend/.env.prod`](./apps/frontend/.env.prod). If you use Convex, also set its production address there.
2. Run `pnpm run build`, then `pnpm dlx wrangler deploy`.
3. Add the [two cookie secrets](./apps/backend/README.md#cookie-secrets), with `pnpm dlx wrangler secret put <NAME>`.

## Structure

- [`apps/`](./apps): the sites, the API and the Convex backend
- [`packages/`](./packages/README.md): packages published to npm, and how to add and release one
- [`locals/`](./locals): code shared by the apps

More: [architecture](./docs/ARCHITECTURE.md), [workflows](./docs/WORKFLOWS.md) and [how to remove parts](./docs/WORKFLOWS.md#removing-parts). [AGENTS.md](./AGENTS.md) guides AI agents.
