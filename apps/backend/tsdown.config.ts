import type { UserConfig } from 'tsdown'
import { precompile } from '@ark/aot/unplugin'
import { defineConfig } from 'tsdown'

const shared = {
  plugins: [
    precompile.rolldown(),
  ],
  inputOptions: {
    resolve: {
      // Only hono-openapi's zod converter imports these. Remove this alias if you describe a route
      // with a zod schema, or the built `spec.json` fails.
      alias: { 'zod/v4/core': false, 'zod-openapi': false, 'zod-to-json-schema': false },
    },
  },
  dts: false,
} satisfies UserConfig

export default defineConfig([
  // Node and AWS Lambda
  {
    ...shared,
    entry: ['./src/node.ts', './src/aws.ts'],
    outDir: 'dist/server',
    deps: { onlyBundle: false },
  },
  // Cloudflare Workers: Wrangler bundles this again and takes the other packages itself, so they
  // resolve to their Workers builds. Only what reads ArkType's Types has to be bundled here.
  {
    ...shared,
    entry: { worker: './src/app.ts' },
    outDir: 'dist/worker',
    deps: {
      neverBundle: true,
      alwaysBundle: [/^(?:@local|backend-convex|arktype|hono-openapi|@standard-community|quansync|zod|zod-openapi|zod-to-json-schema)(?:\/|$)/],
      onlyBundle: false,
    },
    sourcemap: true,
  },
])
