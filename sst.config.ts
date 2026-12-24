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
    })

    return {
      backendUrl: backend.url,
    }
  },
})
