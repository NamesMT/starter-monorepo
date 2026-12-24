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
      url: true,
      handler: 'apps/backend/src/aws.handler',
      timeout: '60 seconds',
      // If you need to process a big amount of data, you should create sub functions
      // instead of rising the spec of the main function.
      memory: '300 MB', // 300 MB is a sweet spot for good performance, capability, and cost from my own experience.
      streaming: !!env.STREAMING_ENABLED && !$dev,
      architecture: 'arm64',
      environment,
      permissions,
    })

    return {
      backendUrl: backend.url,
    }
  },
})
