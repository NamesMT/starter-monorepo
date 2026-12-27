import { describeRoute } from 'hono-openapi'
import { appFactory } from '#src/helpers/factory.js'
import { apiRoute } from './$$'
import { authApp } from './auth/$'
import { clientErrorsRoute } from './clientErrors'
import { dummyConvexTasksRoute } from './dummy/convexTasks'
import { dummyDynamoRoute } from './dummy/dynamo'
import { dummyGrammyRoute } from './dummy/grammy'
import { dummyGreetRoute } from './dummy/greet'
import { dummyHelloRoute } from './dummy/hello'
import { dummyPostgresRoute } from './dummy/postgres'
import { dummyStorageRoute } from './dummy/storage'

export const apiApp = appFactory.createApp()
  // Simple health check route
  .route('', apiRoute)

  // Errors of the site, for the log
  .route('/clientErrors', clientErrorsRoute)

  // Auth app - you'll need to setup WorkOS environment variables.
  .use('/auth/*', describeRoute({
    tags: ['Auth'],
  }))
  .route('/auth', authApp)

  // Some example routes
  .use('/dummy/*', describeRoute({
    tags: ['Examples'],
  }))
  .route('/dummy/convexTasks', dummyConvexTasksRoute)
  .route('/dummy/hello', dummyHelloRoute)
  .route('/dummy/greet', dummyGreetRoute)
  .route('/dummy/grammy', dummyGrammyRoute)
  .route('/dummy/dynamo', dummyDynamoRoute)
  .route('/dummy/postgres', dummyPostgresRoute)
  .route('/dummy/storage', dummyStorageRoute)
