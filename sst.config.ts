/// <reference path="./.sst/platform/config.d.ts" />

// SST does not allow top-level imports here.
export default $config({
  app(input) {
    return {
      name: 'starter-monorepo',
      removal: input?.stage === 'production'
        ? 'retain'
        : 'remove',
      protect: ['production'].includes(input?.stage),
      home: 'aws',
      // The version SST itself uses
      providers: { random: '4.16.6' },
    }
  },
  async run() {
    const { existsSync } = await import('node:fs')
    const { env, loadEnvFile } = await import('node:process')

    // The first file that sets a variable wins, and the shell wins over all of them.
    for (const name of ['.env.prod.local', '.env.prod', '.env']) {
      const file = `${$cli.paths.root}/apps/backend/${name}`
      if (existsSync(file))
        loadEnvFile(file)
    }

    const environment = Object.fromEntries([
      'WORKOS_CLIENT_ID',
      'WORKOS_API_KEY',
      'WORKOS_REDIRECT_URI',
      'FRONTEND_URL',
      'CONVEX_URL',
      'GRAMMY_MAIN_TOKEN',
      'GRAMMY_MAIN_WEBHOOK_SECRET_TOKEN',
      'GRAMMY_MAIN_BOT_INFO',
      'DUMMY_GRAMMY_API_KEY',
      'STREAMING_ENABLED',
      'COOKIE_STATE_SECRET',
      'AUTH_COOKIE_SECRET',
    ].flatMap((name) => {
      const value = env[name]
      return value
        ? [
            [name, value],
          ]
        : []
    }))

    // One address for the frontend and the API. In `sst dev` the frontend runs on your machine instead.
    const router = $dev
      ? undefined
      : new sst.aws.Router('Router', {
          // Has to be in Route 53. For another DNS provider: https://sst.dev/docs/custom-domains
          domain: env.AWS_DOMAIN || undefined,
          // Only CloudFront can call the Lambda, and a request with a body needs an `x-amz-content-sha256`
          // header. `$apiClient` sends it; for webhooks and other clients use 'oac-with-edge-signing'.
          protection: 'oac',
          edge: {
            // Nuxt writes `/blog/post.html`, where SST looks for `/blog/post/index.html`.
            // Only the browser can render a chat, like in `_redirects`.
            viewerRequest: {
              injection: `
                let uri = event.request.uri.replace(/\\/$/, "") || "/";
                if (/^\\/(?!api\\/).+\\/[^/.]+$/.test(uri)) uri += ".html";
                if (uri.startsWith("/chat/")) uri = "/200.html";
                if (!uri.startsWith("/api/")) event.request.uri = uri;`,
            },
            // The same headers as in apps/frontend/public/_headers, on the API's answers too.
            // And status 404 for the page below: S3 finds it, so it answers 200.
            viewerResponse: {
              injection: `
                const headers = event.response.headers;
                headers["x-content-type-options"] = headers["x-content-type-options"] || { value: "nosniff" };
                headers["x-frame-options"] = headers["x-frame-options"] || { value: "SAMEORIGIN" };
                const cache = headers["cache-control"];
                if (event.response.statusCode === 200 && cache && cache.value.endsWith("not-found")) {
                  event.response.statusCode = 404;
                  event.response.statusDescription = "Not Found";
                }`,
            },
          },
        })

    // Generated once and kept in SST's state, unless you set your own.
    const cookieSecret = (name: string) => env[name]
      || new random.RandomPassword(name, { length: 64, special: false }).result

    const backend = new sst.aws.Function('Backend', {
      url: {
        // Hono answers CORS. Lambda's own setting would add a second header, for every origin.
        cors: false,
        router: router && {
          instance: router,
          path: '/api',
          // The most CloudFront allows, before the first byte and between two parts of a stream.
          readTimeout: '60 seconds',
        },
      },
      handler: 'apps/backend/src/aws.handler',
      timeout: '60 seconds',
      // If you need to process a big amount of data, you should create sub functions
      // instead of rising the spec of the main function.
      memory: '300 MB', // 300 MB is a sweet spot for good performance, capability, and cost from my own experience.
      streaming: !!env.STREAMING_ENABLED && !$dev,
      architecture: 'arm64',
      environment: {
        ...router && {
          FRONTEND_URL: router.url,
          WORKOS_REDIRECT_URI: $interpolate`${router.url}/api/auth/callback`,
        },
        // Your own values win, like the FRONTEND_URL of a site on another host.
        ...environment,
        COOKIE_STATE_SECRET: cookieSecret('COOKIE_STATE_SECRET'),
        AUTH_COOKIE_SECRET: cookieSecret('AUTH_COOKIE_SECRET'),
      },
    })

    if (!router)
      return { backendUrl: backend.url }

    const frontend = new sst.aws.StaticSite('Frontend', {
      router: { instance: router },
      path: 'apps/frontend',
      build: {
        command: 'pnpm exec turbo run build --filter=frontend',
        output: '.output/public',
      },
      environment: {
        NUXT_PUBLIC_FRONTEND_URL: router.url,
        NUXT_PUBLIC_BACKEND_URL: router.url,
        ...env.CONVEX_URL && { NUXT_PUBLIC_CONVEX_URL: env.CONVEX_URL },
      },
      // For unknown paths. Behind a router, `errorPage` would show S3's own error.
      // That error still shows for unknown paths that start with a folder's name, like `/blog/x` or `/blogger`.
      indexPage: '404.html',
      assets: {
        // The last match wins.
        fileOptions: [
          { files: '**', cacheControl: 'public,max-age=0,must-revalidate' },
          { files: '**/*.md', cacheControl: 'public,max-age=0,must-revalidate', contentType: 'text/markdown;charset=UTF-8' },
          { files: '404.html', cacheControl: 'public,max-age=0,must-revalidate,not-found' },
          { files: '_nuxt/**', cacheControl: 'public,max-age=31536000,immutable' },
          // Tell open pages about new versions.
          { files: '_nuxt/builds/**', cacheControl: 'public,max-age=0,must-revalidate' },
        ],
      },
    })

    return { url: frontend.url }
  },
})
