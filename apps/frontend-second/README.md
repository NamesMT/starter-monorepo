# frontend-second

A minimal [Nuxt 4](https://nuxt.com/) app on [`@local/nuxt-layer-common`](../../locals/nuxt-layer-common/README.md). `/showcase` shows some of the layer's parts.

It changes one color of the layer in `app/assets/css/theme.css` and takes everything else from it, social image included. Its texts are in the same [sheet](../../locals/locales/README.md) as those of `frontend`.

## Add a site

1. Copy this folder: `cp -r apps/frontend-second apps/my-site`, and delete `.nuxt`, `.output`, `dist` and `node_modules` in the copy.
2. Change `name` in its `package.json`, the port, name and description in `nuxt.config.ts`, and the addresses in `.env.dev` and `.env.prod`.
3. Run `pnpm install`.
4. To put it online, run `pnpm run build --filter=my-site` and upload its `.output/public` to a static host or a Worker of its own. The included [setups](../../docs/DEPLOY.md#4-your-host) only deploy `frontend`.

The API works with one site: it accepts calls from `FRONTEND_URL` only, and returns there after sign-in. A second site that needs either has to be added in `src/app.ts` and `src/api/auth/` of [`apps/backend`](../backend/README.md).
