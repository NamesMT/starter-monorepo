import { DetailedError } from '@namesmt/utils'
import { AwsClient } from 'aws4fetch'
import { env } from 'std-env'
import { requireEnv } from '#src/helpers/env.js'
import { lazy } from '#src/helpers/lazy.js'

/** `codes` holds the error's own, and for a transaction the one of each of its parts. */
export class DynamoError extends Error {
  override name = 'DynamoError'
  constructor(readonly codes: string[], message: string) {
    super(`${codes.join(', ')}: ${message}`)
  }
}

const MAX_ATTEMPTS = 5
const RETRYABLE = new Set([
  'ProvisionedThroughputExceeded',
  'ProvisionedThroughputExceededException',
  'RequestLimitExceeded',
  'ThrottlingError',
  'ThrottlingException',
  'TransactionConflict',
  'TransactionInProgressException',
])

/** DynamoDB's own HTTP API, because the AWS SDK is about 40 times larger. */
export const getDynamo = lazy(() => {
  // On AWS Lambda: the permissions of the function itself, so there are no keys to store.
  const keys = !env.DYNAMO_MAIN_ACCESS_KEY_ID && env.AWS_SESSION_TOKEN
    ? 'AWS'
    : 'DYNAMO_MAIN'
  const region = env.DYNAMO_MAIN_REGION || env.AWS_REGION
  requireEnv('DynamoDB', 'DYNAMO_NOT_CONFIGURED', [
    'DYNAMO_MAIN_TABLE',
    ...region
      ? []
      : ['DYNAMO_MAIN_REGION'],
    `${keys}_ACCESS_KEY_ID`,
    `${keys}_SECRET_ACCESS_KEY`,
  ])

  const aws = new AwsClient({
    accessKeyId: env[`${keys}_ACCESS_KEY_ID`]!,
    secretAccessKey: env[`${keys}_SECRET_ACCESS_KEY`]!,
    sessionToken: keys === 'AWS'
      ? env.AWS_SESSION_TOKEN
      : undefined,
    region,
    service: 'dynamodb',
    // It would not retry throttling, which DynamoDB reports as a 400.
    retries: 0,
  })
  const endpoint = env.DYNAMO_MAIN_ENDPOINT || `https://dynamodb.${region}.amazonaws.com`

  return {
    table: env.DYNAMO_MAIN_TABLE!,

    /** @see https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_Operations_Amazon_DynamoDB.html */
    async call<Output>(operation: string, input: Record<string, unknown>): Promise<Output> {
      for (let attempt = 1; ; attempt++) {
        const res = await aws.fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/x-amz-json-1.0',
            'x-amz-target': `DynamoDB_20120810.${operation}`,
          },
          body: JSON.stringify(input),
          signal: AbortSignal.timeout(5000),
        })
        if (res.ok)
          return await res.json() as Output

        const body = await res.json().catch(() => ({})) as {
          __type?: string
          message?: string
          Message?: string
          CancellationReasons?: { Code: string }[]
        }
        const codes = [
          body.__type?.split('#').pop() ?? `HTTP ${res.status}`,
          ...body.CancellationReasons?.map(reason => reason.Code) ?? [],
        ]
        const error = new DynamoError(codes, body.message ?? body.Message ?? 'no message')
        const isRetryable = !codes.includes('ConditionalCheckFailed')
          && (res.status >= 500 || codes.some(code => RETRYABLE.has(code)))
        if (!isRetryable)
          throw error
        if (attempt === MAX_ATTEMPTS)
          throw new DetailedError('DynamoDB is busy, try again later', { statusCode: 503, code: 'DYNAMO_BUSY', cause: error })

        await new Promise(resolve => setTimeout(resolve, Math.random() * 50 * 2 ** attempt))
      }
    },
  }
})
