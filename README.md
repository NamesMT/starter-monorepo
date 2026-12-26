<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/hero-dark.svg">
  <img src="./.github/readme/hero-light.svg" alt="Hi: your next app, already assembled" width="100%">
</picture>

<h1>starter-monorepo</h1>

**A multi-purpose monorepo starter, built on pnpm and Turborepo.**<br>
Take the full web stack, or strip it down to what you need. TypeScript, Rust, anything.

[Live demo](https://starter-monorepo.namesmt.com) · [API reference](https://starter-monorepo.namesmt.com/api/openapi/ui) · [Architecture](./docs/ARCHITECTURE.md) · [Workflows](./docs/WORKFLOWS.md) · [Deploy](./docs/DEPLOY.md)

</div>

## Quick start

With Git, [Node.js](https://nodejs.org) 24.15 or newer, but not 25, and [pnpm](https://pnpm.io/installation):

```sh
npx giget@latest gh:NamesMT/starter-monorepo my-app
cd my-app
git init -b main && git add -A && git commit -m "chore: start from template"
node scripts/init.mjs --name my-app # puts your name everywhere and installs
pnpm run dev:noConvex               # no account needed
```

Open <https://127.0.0.1:3300> and accept the browser's warning about the [local certificate](./docs/WORKFLOWS.md#local-https).

<details>
<summary>Options: packages only, without chat, your own scope</summary>

| Option of `init.mjs` | |
| --- | --- |
| `--preset packages` | Only packages for npm and crates.io, without the web app. Start with `pnpm run check` |
| `--no-chat` | Leaves out the AI chat |
| `--scope my-org` | The npm scope of your packages. Default: the project's name |
| `--url https://my-app.com` | Your production address, if you know it |

Without any options, it asks you instead. You can also press **Use this template** on GitHub, clone your new repository and run `init.mjs` there.

</details>

## What's in the box

- **Scales down:** only packages, or no chat, [from the start](#quick-start). Everything else goes [part by part](./docs/WORKFLOWS.md#removing-parts).
- **Keeps up:** a project can [merge later versions](./docs/WORKFLOWS.md#update-from-the-template) of the template.
- **Takes other languages:** TypeScript [imports a Rust crate](./packages/README.md#use-rust-from-typescript) like any other package, and the same commands check and release both. [Add yours](./packages/README.md#another-language).

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./.github/readme/parts-dark.svg">
  <img src="./.github/readme/parts-light.svg" alt="The parts of the template. Working right away: two Nuxt sites, a shared layer, six languages, a typed API, packages for npm and crates.io, and tooling. Optional: AI chat, sign-in, Convex, Postgres, DynamoDB and file storage" width="100%">
</picture>
</p>

<table>
<tr>
<td width="50%" valign="top"><img src="./.github/readme/chat.webp" alt="The AI chat answering with a code block"><br><b>AI chat.</b> Shared threads, branches, attachments, any OpenAI- or Anthropic-compatible provider. <a href="./docs/CHAT.md">More</a></td>
<td width="50%" valign="top"><img src="./.github/readme/api.webp" alt="The API reference, open at a sample route"><br><b>API reference.</b> Made from the same Hono routes that the sites call with full types. <a href="https://starter-monorepo.namesmt.com/api/openapi/ui">Try it</a></td>
</tr>
<tr>
<td valign="top"><img src="./.github/readme/dark.webp" alt="Cards and buttons of the demo in the dark theme"><br><b>UI kit.</b> shadcn-vue, light and dark, recolored from <a href="./apps/frontend/app/assets/css/theme.css">one file</a>.</td>
<td valign="top"><img src="./.github/readme/languages.webp" alt="The home page in Vietnamese"><br><b>Six languages.</b> Edited in <a href="./locals/locales/README.md">spreadsheets</a>, shared by the sites and the API.</td>
</tr>
</table>

Also there:

- **Sign-in without a session database:** [WorkOS AuthKit](https://workos.com/docs/authkit) with sealed cookies.
- **Data samples** to keep or delete: [Postgres, DynamoDB and S3-compatible storage](./apps/backend/README.md#database-and-storage).
- **Ready for search and AI agents:** prerendered pages, sitemap, social images, `llms.txt`.
- **Deploys without broken tabs:** open pages offer to reload, and keep working where the host keeps the [build cache](./docs/DEPLOY.md#cloudflare-workers).
- **[Releases per package](./packages/README.md#release-a-package):** changelog, GitHub, npm and crates.io, with [repo-release](https://github.com/NamesMT/repo-release).
- **A template that is tested:** on every push to `main`, CI creates new projects from it and runs their checks.

Payments, e-mail and an admin panel are not included, so pick your own. The sites are Vue and built as static files; for server rendering, [sign-in needs some work](./docs/ARCHITECTURE.md#frontend).

## Find your way

| Folder | |
| --- | --- |
| [`apps/frontend`](./apps/frontend/README.md) | The main site |
| [`apps/frontend-second`](./apps/frontend-second/README.md) | A minimal site: copy it to add another |
| [`apps/backend`](./apps/backend/README.md) | The API |
| [`apps/backend-convex`](./apps/backend-convex/README.md) | Convex functions, and the AI chat's backend |
| [`packages/*`](./packages/README.md) | Packages for npm and crates.io |
| `locals/*` | Shared by the apps: [Nuxt layer](./locals/nuxt-layer-common/README.md), [chat](./locals/nuxt-layer-chat/README.md), [translations](./locals/locales/README.md), helpers |

| Command | |
| --- | --- |
| `pnpm run dev:noConvex` | Starts the sites and the API |
| `pnpm run dev` | The same with Convex and the AI chat, after their [first run](./apps/backend-convex/README.md#first-run) |
| `pnpm run check` | Lint, types and tests |
| `pnpm run lint:fix` | Fixes what ESLint can fix |
| `pnpm run build` | Builds everything |

The second site runs on port 3301, and the API on 3400, with its reference at <https://127.0.0.1:3400/api/openapi/ui>.

To turn on sign-in, see [Local development](./docs/WORKFLOWS.md#local-development).

## Deploy

| Host | |
| --- | --- |
| [Cloudflare Workers](./docs/DEPLOY.md#cloudflare-workers) | One Worker for the site and the API. The demo runs on it |
| [Your own server](./docs/DEPLOY.md#your-own-server) | With HTTPS and updates, through [home-hosted](https://github.com/NamesMT/home-hosted) |
| [Container image](./docs/DEPLOY.md#container-image) | For hosts that run containers. Tested in CI, not yet on such a host |
| [Static host](./docs/DEPLOY.md#static-host-for-the-site-api-elsewhere) | GitHub Pages and others, with the API elsewhere |
| [AWS](./docs/DEPLOY.md#aws-cloudfront-s3-and-lambda) | CloudFront, S3 and Lambda. Not yet tried on a real account |

## Start with a coding agent

[`AGENTS.md`](./AGENTS.md) holds the rules and recipes for coding agents. Paste this into yours:

```text
Create a project from https://github.com/NamesMT/starter-monorepo in a new folder.
Follow the quick start in its README.md. Ask me first for the name, whether I want
a web app or only packages, and whether to keep the AI chat.
Then read AGENTS.md and run `pnpm run check`.
```

## Contributing

Issues and pull requests are welcome. Run `pnpm run check` first, and use [conventional commits](https://www.conventionalcommits.org).

[MIT](./LICENSE) license.
