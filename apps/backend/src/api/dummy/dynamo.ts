import { DetailedError } from '@namesmt/utils'
import { type } from 'arktype'
import { describeRoute, resolver } from 'hono-openapi'
import { bodyLimit } from 'hono/body-limit'
import { checkAuth } from '#src/api/auth/$.middleware.js'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { appFactory } from '#src/helpers/factory.js'
import { errorResponse } from '#src/helpers/openapi.js'
import { rateLimit } from '#src/helpers/rate-limit.js'
import { DynamoError, getDynamo } from '#src/providers/db/dynamo-main.js'

const PAGE_SIZE = 20
const MAX_NOTES = 100

/**
 * One partition per user. Its sort keys are `note#<id>` for each note, and `notes` for their count:
 * counting them by reading would use up the free capacity.
 */
interface NoteItem {
  userId: { S: string }
  itemId: { S: string }
  text: { S: string }
  createdAt: { S: string }
}

const noteType = type({ id: 'string', text: 'string', createdAt: 'string' })
/** Starts with the time, so that notes sort by it. */
const noteIdType = type(/^\d{17}-[\da-f]{8}$/)

const isConditionFailed = (error: unknown) => error instanceof DynamoError && error.codes.includes('ConditionalCheckFailed')

function toNote({ itemId, text, createdAt }: NoteItem) {
  return {
    id: itemId.S.slice('note#'.length),
    text: text.S,
    createdAt: createdAt.S,
  }
}

export const dummyDynamoRoute = appFactory.createApp()
  // Before the session, so that a missing setting is named first.
  .use(async (_c, next) => {
    getDynamo()
    await next()
  })
  .use(checkAuth())
  .use(rateLimit('dynamo'))

  .get(
    '',
    describeRoute({
      summary: 'List your notes in DynamoDB',
      description: `Returns the signed-in user's own notes, newest first, ${PAGE_SIZE} at a time. Send \`next\` back as \`after\` for the following page, until it is \`null\`; the last page may be empty.`,
      responses: {
        200: {
          description: 'A page of notes',
          content: {
            'application/json': {
              schema: resolver(type({
                notes: noteType.array(),
                next: 'string | null',
              })),
            },
          },
        },
        503: errorResponse('DynamoDB is not configured (`DYNAMO_NOT_CONFIGURED`) or over its capacity (`DYNAMO_BUSY`).'),
      },
    }),
    customArktypeValidator('query', type({ 'after?': noteIdType })),
    async (c) => {
      const { after } = c.req.valid('query')
      const userId = { S: c.get('backend-auth').data.userAuth!.id }
      const { table, call } = getDynamo()

      const { Items, LastEvaluatedKey } = await call<{ Items: NoteItem[], LastEvaluatedKey?: NoteItem }>('Query', {
        TableName: table,
        KeyConditionExpression: 'userId = :userId AND begins_with(itemId, :prefix)',
        ExpressionAttributeValues: {
          ':userId': userId,
          ':prefix': { S: 'note#' },
        },
        ExclusiveStartKey: after && {
          userId,
          itemId: { S: `note#${after}` },
        },
        ScanIndexForward: false,
        Limit: PAGE_SIZE,
        // Otherwise the list could miss the last change.
        ConsistentRead: true,
      })
      return c.json({
        notes: Items.map(toNote),
        next: LastEvaluatedKey
          ? LastEvaluatedKey.itemId.S.slice('note#'.length)
          : null,
      })
    },
  )

  .post(
    '',
    describeRoute({
      summary: 'Add a note to DynamoDB',
      description: `Saves a note of at most 1,000 characters for the signed-in user, who can have ${MAX_NOTES} of them.`,
      responses: {
        201: {
          description: 'The new note',
          content: {
            'application/json': {
              schema: resolver(noteType),
            },
          },
        },
        409: errorResponse('You already have the most notes allowed (`TOO_MANY_NOTES`).'),
        413: errorResponse('The body is too large.'),
        503: errorResponse('DynamoDB is not configured (`DYNAMO_NOT_CONFIGURED`) or over its capacity (`DYNAMO_BUSY`).'),
      },
    }),
    bodyLimit({ maxSize: 16 * 1024 }),
    customArktypeValidator('json', type({ text: '0 < string <= 1000' })),
    async (c) => {
      const userId = { S: c.get('backend-auth').data.userAuth!.id }
      const { table, call } = getDynamo()

      const createdAt = new Date().toISOString()
      const item: NoteItem = {
        userId,
        itemId: { S: `note#${createdAt.replace(/\D/g, '')}-${crypto.randomUUID().slice(0, 8)}` },
        text: { S: c.req.valid('json').text },
        createdAt: { S: createdAt },
      }
      await call('TransactWriteItems', {
        // Makes a retry safe when only the answer was lost.
        ClientRequestToken: crypto.randomUUID(),
        TransactItems: [
          {
            Update: {
              TableName: table,
              Key: {
                userId,
                itemId: { S: 'notes' },
              },
              UpdateExpression: 'ADD noteCount :one',
              ConditionExpression: 'attribute_not_exists(noteCount) OR noteCount < :max',
              ExpressionAttributeValues: {
                ':one': { N: '1' },
                ':max': { N: `${MAX_NOTES}` },
              },
            },
          },
          {
            Put: { TableName: table, Item: item },
          },
        ],
      }).catch((error) => {
        throw isConditionFailed(error)
          ? new DetailedError(`You can have at most ${MAX_NOTES} notes`, { statusCode: 409, code: 'TOO_MANY_NOTES' })
          : error
      })
      return c.json(toNote(item), 201)
    },
  )

  .delete(
    '/:id',
    describeRoute({
      summary: 'Delete one of your notes in DynamoDB',
      description: 'Deletes a note of the signed-in user. Someone else\'s note is answered like one that does not exist.',
      responses: {
        204: { description: 'Deleted' },
        404: errorResponse('You have no such note (`NOTE_NOT_FOUND`).'),
        503: errorResponse('DynamoDB is not configured (`DYNAMO_NOT_CONFIGURED`) or over its capacity (`DYNAMO_BUSY`).'),
      },
    }),
    customArktypeValidator('param', type({ id: noteIdType })),
    async (c) => {
      const userId = { S: c.get('backend-auth').data.userAuth!.id }
      const { table, call } = getDynamo()

      await call('TransactWriteItems', {
        ClientRequestToken: crypto.randomUUID(),
        TransactItems: [
          {
            Delete: {
              TableName: table,
              Key: {
                userId,
                itemId: { S: `note#${c.req.valid('param').id}` },
              },
              ConditionExpression: 'attribute_exists(itemId)',
            },
          },
          {
            Update: {
              TableName: table,
              Key: {
                userId,
                itemId: { S: 'notes' },
              },
              UpdateExpression: 'ADD noteCount :minusOne',
              ExpressionAttributeValues: {
                ':minusOne': { N: '-1' },
              },
            },
          },
        ],
      }).catch((error) => {
        throw isConditionFailed(error)
          ? new DetailedError('Note not found', { statusCode: 404, code: 'NOTE_NOT_FOUND' })
          : error
      })
      return c.body(null, 204)
    },
  )
