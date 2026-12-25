import { DetailedError } from '@namesmt/utils'
import { type } from 'arktype'
import { describeRoute, resolver } from 'hono-openapi'
import { bodyLimit } from 'hono/body-limit'
import { checkAuth } from '#src/api/auth/$.middleware.js'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { appFactory } from '#src/helpers/factory.js'
import { errorResponse } from '#src/helpers/openapi.js'
import { rateLimit } from '#src/helpers/rate-limit.js'

/** Loaded by the first request that needs it: Drizzle and `pg` would slow down every start. */
const loadHelper = () => import('./postgres.helper')

const noteType = type({ id: 'number', text: 'string', createdAt: 'string' })
/** Up to nine digits, which always fit the column's `integer`. */
const noteIdType = type(/^[1-9]\d{0,8}$/)

export const dummyPostgresRoute = appFactory.createApp()
  // Before the session, so that a missing setting is named first.
  .use(async (c, next) => {
    const { getPostgres } = await import('#src/providers/db/postgres-main.js')
    getPostgres(c)
    await next()
  })
  .use(checkAuth())
  .use(rateLimit('postgres'))

  .get(
    '',
    describeRoute({
      summary: 'List your notes in Postgres',
      description: `Returns the signed-in user's own notes, newest first, 20 at a time. Send \`next\` back as \`after\` for the following page, until it is \`null\`; the last page may be empty.`,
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
        503: errorResponse('Postgres is not configured (`POSTGRES_NOT_CONFIGURED`).'),
      },
    }),
    customArktypeValidator('query', type({ 'after?': noteIdType })),
    async (c) => {
      const { after } = c.req.valid('query')
      const { listNotes } = await loadHelper()
      return c.json(await listNotes(c, c.get('backend-auth').data.userAuth!.id, after
        ? +after
        : undefined))
    },
  )

  .post(
    '',
    describeRoute({
      summary: 'Add a note to Postgres',
      description: `Saves a note of at most 1,000 characters for the signed-in user, who can have 100 of them.`,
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
        503: errorResponse('Postgres is not configured (`POSTGRES_NOT_CONFIGURED`).'),
      },
    }),
    bodyLimit({ maxSize: 16 * 1024 }),
    // Postgres can't store a NUL character.
    customArktypeValidator('json', type({
      text: type('0 < string <= 1000').and(/^[^\0]*$/),
    })),
    async (c) => {
      const { addNote } = await loadHelper()
      const note = await addNote(c, c.get('backend-auth').data.userAuth!.id, c.req.valid('json').text)
      if (!note)
        throw new DetailedError('You can have at most 100 notes', { statusCode: 409, code: 'TOO_MANY_NOTES' })
      return c.json(note, 201)
    },
  )

  .delete(
    '/:id',
    describeRoute({
      summary: 'Delete one of your notes in Postgres',
      description: 'Deletes a note of the signed-in user. Someone else\'s note is answered like one that does not exist.',
      responses: {
        204: { description: 'Deleted' },
        404: errorResponse('You have no such note (`NOTE_NOT_FOUND`).'),
        503: errorResponse('Postgres is not configured (`POSTGRES_NOT_CONFIGURED`).'),
      },
    }),
    customArktypeValidator('param', type({ id: noteIdType })),
    async (c) => {
      const { deleteNote } = await loadHelper()
      if (!await deleteNote(c, c.get('backend-auth').data.userAuth!.id, +c.req.valid('param').id))
        throw new DetailedError('Note not found', { statusCode: 404, code: 'NOTE_NOT_FOUND' })
      return c.body(null, 204)
    },
  )
