FROM node:24-slim AS build
# Switches to the version of `packageManager` in package.json by itself
RUN npm install --global pnpm@12
WORKDIR /app
COPY . .
RUN CI=true SKIP_INSTALL_SIMPLE_GIT_HOOKS=1 pnpm install --frozen-lockfile
# The pages contain these addresses. Each one not given here comes from apps/frontend/.env.prod
ARG NUXT_PUBLIC_FRONTEND_URL
ARG NUXT_PUBLIC_BACKEND_URL
ARG NUXT_PUBLIC_CONVEX_URL
RUN pnpm run build --filter=frontend --filter=backend

FROM node:24-slim
WORKDIR /app
COPY --from=build /app/apps/backend/dist/server apps/backend/dist/server
COPY --from=build /app/apps/frontend/.output/public apps/frontend/.output/public
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
CMD ["node", "apps/backend/dist/server/node.mjs"]
