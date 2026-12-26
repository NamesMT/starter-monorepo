import { AwsClient } from 'aws4fetch'
import { env } from 'std-env'
import { requireEnv } from '#src/helpers/env.js'
import { lazy } from '#src/helpers/lazy.js'

/** Any storage that speaks S3's protocol: AWS S3, Cloudflare R2, or a server of your own. */
export const getS3 = lazy(() => {
  // On AWS Lambda: the permissions of the function itself, so there are no keys to store.
  const keys = !env.S3_MAIN_ACCESS_KEY_ID && env.AWS_SESSION_TOKEN
    ? 'AWS'
    : 'S3_MAIN'
  requireEnv('Storage', 'STORAGE_NOT_CONFIGURED', [
    'S3_MAIN_BUCKET_URL',
    `${keys}_ACCESS_KEY_ID`,
    `${keys}_SECRET_ACCESS_KEY`,
  ])

  const aws = new AwsClient({
    accessKeyId: env[`${keys}_ACCESS_KEY_ID`]!,
    secretAccessKey: env[`${keys}_SECRET_ACCESS_KEY`]!,
    sessionToken: keys === 'AWS'
      ? env.AWS_SESSION_TOKEN
      : undefined,
    // When unset: read from an AWS or R2 address, otherwise us-east-1.
    region: env.S3_MAIN_REGION || undefined,
    service: 's3',
    retries: 2,
  })
  const bucketUrl = env.S3_MAIN_BUCKET_URL!.replace(/\/$/, '')

  /** `path` is an object's key, or a query on the bucket such as `?list-type=2`. A 404 is an answer, other failures throw. */
  return async (method: 'GET' | 'PUT' | 'DELETE', path: string, init: { headers?: Record<string, string>, body?: Blob } = {}) => {
    const res = await aws.fetch(`${bucketUrl}/${path}`, {
      method,
      ...init,
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok && res.status !== 404) {
      // Not the whole answer: it may repeat the session token.
      const [, code = 'no code'] = /<Code>(\w+)<\/Code>/.exec(await res.text()) ?? []
      throw new Error(`Storage answered ${res.status}: ${code}`)
    }
    return res
  }
})
