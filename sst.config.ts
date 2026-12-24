/// <reference path="./.sst/platform/config.d.ts" />

import { fileURLToPath } from 'node:url'
import { objectPick } from '@namesmt/utils'
import { config } from 'dotenv'
import { dirname, resolve } from 'pathe'
import { env } from 'std-env'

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
    // // Loading apps/backend's .env files
    // sst.config.ts will be compiled to .sst/platform/eval, we need to move out from it.
    const currentDir = dirname(fileURLToPath(import.meta.url))
    const rootDir = resolve(currentDir, '../../../')
    const backendDir = resolve(rootDir, 'apps/backend/')
    config({
      path: [
        resolve(backendDir, '.env.prod.local'),
        resolve(backendDir, '.env.prod'),
        resolve(backendDir, '.env'),
      ],
    })
    // //

    const backend = new sst.aws.Function('Backend', {
      url: true,
      // bundle: 'apps/backend/dist',
      handler: 'apps/backend/src/aws.handler',
      timeout: '60 seconds',
      // If you need to process a big amount of data, you should create sub functions
      // instead of rising the spec of the main function.
      memory: '300 MB', // 300 MB is a sweet spot for good performance, capability, and cost from my own experience.
      streaming: !!env.STREAMING_ENABLED && !$dev,
      architecture: 'arm64',
      environment: {
        ...objectPick(env, [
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
        ]),
      },
    })

    return {
      backendUrl: backend.url,
    }
  },
})
