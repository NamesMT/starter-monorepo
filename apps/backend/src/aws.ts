import { createTriggerFactory, handle, streamHandle } from 'hono-adapter-aws-lambda'
import { env } from 'std-env'
import { appFactory } from '#src/helpers/factory.js'
import { app } from './app'

/** Routes for AWS events that are not HTTP requests, such as SQS or S3. */
const triggerFactory = createTriggerFactory(appFactory.createApp())

// Register handlers here, before `app.route` below: Hono copies the routes at that moment.
// triggerFactory.on('aws:sqs', '$!', c => handleMessages((c.env.event as SQSEvent).Records))

app.route('/', triggerFactory.honoApp)

export const handler: ReturnType<typeof streamHandle> | ReturnType<typeof handle> = (env.STREAMING_ENABLED && !env.SST_LIVE)
  ? streamHandle(app)
  : handle(app)
