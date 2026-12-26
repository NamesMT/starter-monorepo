# starter-monorepo

Describe your project here.

## Develop

Needs [Node.js](https://nodejs.org/) 24.15 or newer, but not 25, and [pnpm](https://pnpm.io/).

```sh
pnpm install
pnpm run dev:noConvex # everything except Convex
pnpm run dev          # everything, after the first run of apps/backend-convex
pnpm run check        # lint, types and tests
pnpm run lint:fix     # fixes what ESLint can fix
pnpm run build
```

The site is at <https://127.0.0.1:3300>, the API reference at <https://127.0.0.1:3400/api/openapi/ui>. Your browser warns about the [local certificate](./docs/WORKFLOWS.md#local-https): accept it.

- **Convex** asks a few questions once: see [First run](./apps/backend-convex/README.md#first-run).
- **Sign-in** is off until it has your `WORKOS_*` keys. To try it without them, run `pnpm run dev:auth`: see [Local sign-in](./docs/WORKFLOWS.md#local-sign-in). For your own, copy `apps/backend/.env.dev` to `.env.dev.local` beside it, which git ignores, and set them there. In the WorkOS dashboard, add `https://127.0.0.1:3300/api/auth/callback` as a redirect URI.

## Structure

- [`apps/`](./apps): the sites, the API and the Convex backend
- [`packages/`](./packages/README.md): packages published to npm, and how to add and release one
- [`locals/`](./locals): code shared by the apps

More: [architecture](./docs/ARCHITECTURE.md), [workflows](./docs/WORKFLOWS.md) and [how to remove parts](./docs/WORKFLOWS.md#removing-parts). [AGENTS.md](./AGENTS.md) guides AI agents.

## Deploy

See [Deploy](./docs/DEPLOY.md) for Cloudflare, AWS, containers, static hosts and your own server.
