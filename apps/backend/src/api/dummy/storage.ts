import { DetailedError } from '@namesmt/utils'
import { type } from 'arktype'
import { describeRoute, resolver } from 'hono-openapi'
import { bodyLimit } from 'hono/body-limit'
import { checkAuth } from '#src/api/auth/$.middleware.js'
import { customArktypeValidator } from '#src/helpers/arktype.js'
import { appFactory } from '#src/helpers/factory.js'
import { errorResponse } from '#src/helpers/openapi.js'
import { rateLimit } from '#src/helpers/rate-limit.js'
import { getS3 } from '#src/providers/storage/s3-main.js'

/** AWS Lambda takes bodies of up to 6 MB, which hold about 4.5 MB of file. */
const MAX_FILE_SIZE = 4 * 1000 * 1000

/** Nothing that a browser would run as a page, so neither HTML nor SVG. */
const extensions: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
}

/** Each user has ten numbered places. This caps what anyone can store, without counting. */
const slotType = type(/^(?:[1-9]|10)$/)

const notConfiguredResponse = errorResponse('Storage is not configured (`STORAGE_NOT_CONFIGURED`).')

/** `userId` always comes from the session. */
const objectKey = (userId: string, slot: string) => `users/${userId}/${slot}`

export const dummyStorageRoute = appFactory.createApp()
  // Before the session, so that a missing setting is named first.
  .use(async (_c, next) => {
    getS3()
    await next()
  })
  .use(checkAuth())
  .use(rateLimit('storage'))

  .get(
    '',
    describeRoute({
      summary: 'List your files',
      description: 'Returns which of the signed-in user\'s ten places hold a file.',
      responses: {
        200: {
          description: 'The files',
          content: {
            'application/json': {
              schema: resolver(type({ slot: 'string', size: 'number', uploadedAt: 'string' }).array()),
            },
          },
        },
        503: notConfiguredResponse,
      },
    }),
    async (c) => {
      const prefix = objectKey(c.get('backend-auth').data.userAuth!.id, '')
      const res = await getS3()('GET', `?${new URLSearchParams({ 'list-type': '2', prefix })}`)
      if (!res.ok)
        throw new Error('The bucket does not exist')

      const files = [
        ...(await res.text()).matchAll(/<Contents>(.*?)<\/Contents>/gs),
      ].map(([, xml]) => {
        const read = (tag: string) => xml!.match(new RegExp(`<${tag}>(.*?)</${tag}>`))![1]!
        return {
          slot: read('Key').slice(prefix.length),
          size: +read('Size'),
          uploadedAt: read('LastModified'),
        }
      })
      // Not every server lists by name: R2 may answer 10 before 1.
      return c.json(files.sort((a, b) => +a.slot - +b.slot))
    },
  )

  .put(
    '/:slot',
    describeRoute({
      summary: 'Upload a file',
      description: 'Stores a PNG, JPEG, WebP or PDF file of at most 4 MB in one of the signed-in user\'s ten places, replacing what was there.',
      // An ArkType `File` has no JSON Schema of its own.
      requestBody: {
        content: {
          'multipart/form-data': {
            schema: {
              type: 'object',
              properties: {
                file: { type: 'string', format: 'binary' },
              },
            },
          },
        },
      },
      responses: {
        204: { description: 'Stored' },
        413: errorResponse('The file is too large.'),
        415: errorResponse('This type of file is not allowed (`FILE_TYPE_NOT_ALLOWED`).'),
        503: notConfiguredResponse,
      },
    }),
    // Some room for the form around the file.
    bodyLimit({ maxSize: MAX_FILE_SIZE + 10_000 }),
    customArktypeValidator('param', type({ slot: slotType })),
    customArktypeValidator('form', type({ file: 'File' })),
    async (c) => {
      const { file } = c.req.valid('form')
      if (file.size > MAX_FILE_SIZE)
        throw new DetailedError('The file is larger than 4 MB', { statusCode: 413, code: 'FILE_TOO_LARGE' })
      if (!Object.hasOwn(extensions, file.type))
        throw new DetailedError('Only PNG, JPEG, WebP and PDF files are allowed', { statusCode: 415, code: 'FILE_TYPE_NOT_ALLOWED' })

      const key = objectKey(c.get('backend-auth').data.userAuth!.id, c.req.valid('param').slot)
      const res = await getS3()('PUT', key, {
        headers: { 'content-type': file.type },
        body: file,
      })
      if (!res.ok)
        throw new Error('The bucket does not exist')
      return c.body(null, 204)
    },
  )

  .get(
    '/:slot',
    describeRoute({
      summary: 'Download a file',
      description: 'Returns one of the signed-in user\'s files, always as a download.',
      responses: {
        200: {
          description: 'The file',
          content: Object.fromEntries(Object.keys(extensions).map(mime => [
            mime,
            {
              schema: { type: 'string', format: 'binary' },
            },
          ])),
        },
        404: errorResponse('You have no file there (`FILE_NOT_FOUND`).'),
        503: notConfiguredResponse,
      },
    }),
    customArktypeValidator('param', type({ slot: slotType })),
    async (c) => {
      const { slot } = c.req.valid('param')
      const res = await getS3()('GET', objectKey(c.get('backend-auth').data.userAuth!.id, slot))
      if (!res.ok)
        throw new DetailedError('File not found', { statusCode: 404, code: 'FILE_NOT_FOUND' })

      // The file says what it is only by its uploader's word: never let a browser open it on this origin.
      const mime = res.headers.get('content-type') ?? ''
      const extension = extensions[mime]
      return new Response(res.body, {
        headers: {
          'Content-Type': extension
            ? mime
            : 'application/octet-stream',
          'Content-Disposition': `attachment; filename="file-${slot}.${extension ?? 'bin'}"`,
          'Cache-Control': 'private, no-store',
        },
      })
    },
  )

  .delete(
    '/:slot',
    describeRoute({
      summary: 'Delete a file',
      description: 'Empties one of the signed-in user\'s places. Also answers 204 when it was empty.',
      responses: {
        204: { description: 'Deleted' },
        503: notConfiguredResponse,
      },
    }),
    customArktypeValidator('param', type({ slot: slotType })),
    async (c) => {
      await getS3()('DELETE', objectKey(c.get('backend-auth').data.userAuth!.id, c.req.valid('param').slot))
      return c.body(null, 204)
    },
  )
