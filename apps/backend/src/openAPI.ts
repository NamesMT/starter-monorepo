import type { StandardJSONSchemaV1 } from '@standard-schema/spec'
import type { Hono } from 'hono'
import type { GenerateSpecOptions } from 'hono-openapi'
import { Scalar } from '@scalar/hono-api-reference'
import { loadVendor, openAPIRouteHandler } from 'hono-openapi'
import { errorResponse, errorSchema, securitySchemes } from '#src/helpers/openapi.js'

/**
 * Public route prefix: the paths the CDN/proxy exposes to the internet (`FRONTEND_URL` + `/api`).
 * The spec and UI live under it, so the browser reaches them on the same origin as the API.
 */
const PUBLIC_PREFIX = '/api'

/**
 * Pinned `@scalar/api-reference` ESM build. By default the integration loads the *latest* bundle
 * from jsDelivr with no version; `bundle` wins over `cdn` and over that default, and the pinned
 * entry derives its chunk URLs from its own release, so the whole UI stays in step.
 */
const SCALAR_BUNDLE_URL = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.76.0/esm.js'

/** Routes name theirs with `describeRoute({ tags })`, on themselves or on a prefix. */
const tags = [
  { name: 'Status', description: 'Liveness of the API itself.' },
  { name: 'Auth', description: 'WorkOS AuthKit sign-in, sign-out and session state.' },
  { name: 'Examples', description: 'Sample routes, safe to delete.' },
]

// The build precompiles ArkType's Types, which leaves out the `.in`/`.out` that hono-openapi reads
// by default. This reads the same schema through Standard Schema, with or without precompiling.
loadVendor('arktype', {
  toJSONSchema: (schema, options) =>
    (schema as StandardJSONSchemaV1)['~standard'].jsonSchema[options?.io === 'output'
      ? 'output'
      : 'input']({ target: 'draft-2020-12' }),
})

const description = `
# starter-monorepo backend

The static frontends call it same-origin under \`/api\` in
production (Cloudflare Workers, or CloudFront in front of a Lambda Function URL) and through a dev
proxy locally, so every path below is relative to that prefix.

## Signing in

Authentication is a **sealed session cookie**, not a bearer token.

1. \`GET /api/auth/login?path=/somewhere\` redirects to WorkOS AuthKit.
2. AuthKit redirects back to \`GET /api/auth/callback?code=…\`.
3. The callback exchanges the code, stores the WorkOS user plus its access/refresh tokens in the
   \`backend-auth\` cookie (sealed and \`HttpOnly\`, \`Secure\`, \`SameSite=Lax\`, 90 min), and redirects to
   \`path\` on the frontend. When sign-in cannot finish, it redirects there without a new session and
   with \`signIn=failed\` in the query.
4. \`GET /api/auth/authState\` reports the current session; \`GET /api/auth/logout\` revokes it.

A non-browser client must persist and replay the \`Set-Cookie\` headers; there is no header-based
token to send. The callback also requires the \`state\` value that \`/login\` stored, so a sign-in
cannot be completed in a browser that did not start it.

## Permissions

**There is currently one permission level: signed in or not.** No roles, scopes or permission
tokens are implemented yet — a route either requires any valid session (\`checkAuth()\`) or accepts
anonymous callers. When scopes are added they will show up on the operations that need them.

## Errors

Every answer names its request in \`X-Request-Id\`, which finds it in the server's log.

Failures return a JSON body matching \`#/components/schemas/Error\`:

\`\`\`json
{ "message": "Validation failed", "code": "DetailedError", "detail": [ /* issues */ ] }
\`\`\`

| Status | Meaning |
| --- | --- |
| \`400\` | Request validation failed; \`detail\` lists the failing fields. |
| \`401\` | No session, or the session's token is expired/revoked. Sign in again. |
| \`403\` | Authenticated but not allowed (reserved; no route enforces roles yet). |
| \`404\` | Unknown route, or the item is not yours or does not exist. **Quirk:** \`/api/*\` misses are plain text \`four-o-four\`, not the JSON body. |
| \`409\`, \`413\`, \`415\` | A limit of the operation: too many items, too large, or a type of file that is not allowed. |
| \`429\` | Too many requests of one user, or on Cloudflare of one address, to a sample that costs something (\`RATE_LIMITED\`). \`Retry-After\` says how many seconds to wait. |
| \`500\` | Unhandled failure. Outside development the body only says \`INTERNAL_ERROR\`; the cause is in the server's log. |
| \`503\` | A service is not set up (\`*_NOT_CONFIGURED\`, naming the settings) or is busy, or authentication is unavailable: \`AUTH_NOT_CONFIGURED\` when the WorkOS env is missing, \`AUTH_REFRESH_UNAVAILABLE\` when WorkOS cannot be reached to refresh an expired token or for the keys that check one. The session is kept; retry later. |

## Quirks

- Unknown paths **outside** \`/api\` get the frontend's HTML \`404\` page, not a plain text answer.
- CORS allows exactly one origin (\`FRONTEND_URL\`), always with credentials; any other origin
  gets no CORS headers.
- Behind CloudFront + Lambda Function URL, \`POST\`/\`PUT\` bodies must be signed with an
  \`x-amz-content-sha256\` header; a client calling the API directly can omit it.
- \`SameSite=Lax\` means cross-site \`fetch\` calls do not carry the session cookie: browser clients
  must be same-origin.
`

const documentation: GenerateSpecOptions['documentation'] = {
  info: {
    title: `starter-monorepo's backend`,
    version: '1.0.0',
    description,
  },
  tags,
  components: {
    securitySchemes,
    schemas: { Error: errorSchema },
  },
}

export function setupOpenAPI(app: Hono<any, any>, prefix = `${PUBLIC_PREFIX}/openapi`) {
  app.get(`${prefix}/spec.json`, openAPIRouteHandler(app, {
    documentation,
    defaultValidationErrorResponse: errorResponse('Request validation failed.'),
  }))

  app.get(
    `${prefix}/ui`,
    Scalar({
      theme: 'deepSpace',
      pageTitle: `starter-monorepo's backend`,
      url: `${prefix}/spec.json`,
      telemetry: false,
      bundle: SCALAR_BUNDLE_URL,
    }),
  )
}
