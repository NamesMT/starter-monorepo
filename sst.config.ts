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
    const { existsSync, readFileSync } = await import('node:fs')
    const { env, loadEnvFile } = await import('node:process')

    // The first file that sets a variable wins, and the shell wins over all of them.
    for (const name of ['.env.prod.local', '.env.prod', '.env']) {
      const file = `${$cli.paths.root}/apps/backend/${name}`
      if (existsSync(file))
        loadEnvFile(file)
    }

    const environment: Record<string, $util.Input<string>> = Object.fromEntries([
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
      'POSTGRES_MAIN_URL',
      'DYNAMO_MAIN_TABLE',
      'DYNAMO_MAIN_REGION',
      'DYNAMO_MAIN_ACCESS_KEY_ID',
      'DYNAMO_MAIN_SECRET_ACCESS_KEY',
      'S3_MAIN_BUCKET_URL',
      'S3_MAIN_REGION',
      'S3_MAIN_ACCESS_KEY_ID',
      'S3_MAIN_SECRET_ACCESS_KEY',
    ].flatMap((name) => {
      const value = env[name]
      return value
        ? [
            [name, value],
          ]
        : []
    }))

    // The headers for `/*`, read like in apps/backend/src/frontend.ts
    const siteHeaders: Record<string, { value: string }> = {}
    let path = ''
    for (const line of readFileSync(`${$cli.paths.root}/apps/frontend/public/_headers`, 'utf8').split(/\r?\n/)) {
      if (!/^\s*[^#\s]/.test(line))
        continue
      if (/^\S/.test(line)) {
        path = line.trim()
      }
      else if (path === '/*') {
        const [, name, value] = /^([\w-]+):(.+)$/.exec(line.trim()) ?? []
        if (!name || !value)
          throw new Error(`_headers: not supported on AWS for all pages: "${line.trim()}"`)
        siteHeaders[name.toLowerCase()] = {
          value: value.trim(),
        }
      }
    }
    if (!Object.keys(siteHeaders).length)
      throw new Error('_headers: no headers for /*')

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
            // The headers for `/*` in apps/frontend/public/_headers, on the API's answers too.
            // And status 404 for the page below: S3 finds it, so it answers 200.
            viewerResponse: {
              injection: `
                const headers = event.response.headers;
                const siteHeaders = ${JSON.stringify(siteHeaders)};
                for (const name in siteHeaders) headers[name] = headers[name] || siteHeaders[name];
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

    // Off by default. The backend reaches both with its own permissions, so there are no keys to store.
    // Not `link`: it would allow every action, such as deleting the table.
    const permissions: sst.aws.FunctionPermissionArgs[] = []

    if (env.DYNAMO_MAIN_CREATE === 'true') {
      const table = new sst.aws.Dynamo('DynamoMain', {
        // The same as in apps/backend/scripts/dynamo-table.ts
        fields: { userId: 'string', itemId: 'string' },
        primaryIndex: { hashKey: 'userId', rangeKey: 'itemId' },
        transform: {
          table: {
            // SST's defaults, on-demand capacity and continuous backups, are not in the free tier.
            // Its 25 units of each are shared by all tables, indexes and stages of the account.
            billingMode: 'PROVISIONED',
            readCapacity: 5,
            writeCapacity: 5,
            // Turn it on for data that matters: without it there are no backups.
            pointInTimeRecovery: { enabled: false },
          },
        },
      })
      environment.DYNAMO_MAIN_TABLE = table.name
      permissions.push({
        actions: [
          'dynamodb:Query',
          'dynamodb:PutItem',
          'dynamodb:UpdateItem',
          'dynamodb:DeleteItem',
        ],
        resources: [table.arn],
      })
    }

    if (env.S3_MAIN_CREATE === 'true') {
      // Private, and without CORS: files go through the backend.
      const bucket = new sst.aws.Bucket('S3Main', { cors: false })
      environment.S3_MAIN_BUCKET_URL = $interpolate`https://${bucket.nodes.bucket.bucketRegionalDomainName}`
      permissions.push(
        {
          actions: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
          resources: [$interpolate`${bucket.arn}/users/*`],
        },
        // Lists files, and makes a missing one a 404 instead of a 403.
        {
          actions: ['s3:ListBucket'],
          resources: [bucket.arn],
        },
      )
    }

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
      permissions,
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
          { files: '_locales/**', cacheControl: 'public,max-age=3600,stale-while-revalidate=86400' },
          // Tell open pages about new versions.
          { files: '_nuxt/builds/**', cacheControl: 'public,max-age=0,must-revalidate' },
        ],
      },
    })

    return { url: frontend.url }
  },
})
