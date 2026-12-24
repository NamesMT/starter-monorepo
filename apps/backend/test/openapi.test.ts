import process from 'node:process'
import { describe, expect, it } from 'vitest'

process.env.FRONTEND_URL ||= 'https://127.0.0.1:3300'
process.env.COOKIE_STATE_SECRET = crypto.randomUUID()
process.env.AUTH_COOKIE_SECRET = crypto.randomUUID()

const { app } = await import('#src/app.js')

const res = await app.request('/api/openapi/spec.json')
const spec = await res.json() as {
  tags: { name: string }[]
  components: { securitySchemes: Record<string, unknown> }
  paths: Record<string, Record<string, {
    summary?: string
    tags?: string[]
    security?: Record<string, unknown>[]
    responses: Record<string, unknown>
  }>>
}
const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
  Object.entries(item).map(([method, operation]) => ({ id: `${method} ${path}`, operation })))

describe('the public API document', () => {
  it('lists the API it is served from', () => {
    expect(spec.paths).toHaveProperty('/api')
    expect(spec.paths).toHaveProperty('/api/auth/authState')
  })

  it.each(operations)('summarizes $id and files it under declared tags', ({ operation }) => {
    expect(operation.summary).toBeTruthy()
    expect(operation.tags).toHaveLength(1)
    expect(spec.tags.map(tag => tag.name)).toContain(operation.tags![0])
  })

  it('names a declared scheme wherever a session is read', () => {
    const guarded = operations.filter(({ operation }) => operation.security || operation.responses['401'])

    expect(guarded.length).toBeGreaterThan(0)
    for (const { id, operation } of guarded) {
      const schemes = (operation.security ?? []).flatMap(requirement => Object.keys(requirement))
      expect(schemes, id).not.toHaveLength(0)
      expect(Object.keys(spec.components.securitySchemes), id).toEqual(expect.arrayContaining(schemes))
    }
  })

  it('leaves out the Telegram routes', () => {
    expect(spec.paths).not.toHaveProperty('/api/dummy/grammy')
  })

  it('has a UI with a pinned Scalar and no telemetry', async () => {
    const html = await (await app.request('/api/openapi/ui')).text()

    expect(html).toMatch(/@scalar\/api-reference@\d+\.\d+\.\d+/)
    expect(html).toMatch(/"telemetry":\s*false/)
  })
})
