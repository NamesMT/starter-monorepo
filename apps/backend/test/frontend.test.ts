import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { serveFrontend } from '#src/frontend.js'

const root = await mkdtemp(join(tmpdir(), 'frontend-'))
const site = join(root, 'public')

async function write(files: Record<string, string>, dir = site) {
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true })
    await writeFile(join(dir, name), text)
  }
}

let serve: Awaited<ReturnType<typeof serveFrontend>>
async function get(path: string, init?: RequestInit) {
  const res = await serve(new Request(`http://localhost${path}`, init), () => new Response('api', { status: 418 }))
  // Closes the file.
  return new Response(await res.arrayBuffer(), res)
}

beforeAll(async () => {
  await write({ 'secret.txt': 'secret' }, root)
  await write({
    'index.html': 'home',
    'test.html': 'test',
    'blog/post.html': 'post',
    '200.html': 'app',
    '404.html': 'not found page',
    '.env': 'secret',
    'notes.md': 'notes',
    '_nuxt/a.js': 'script',
    '_nuxt/builds/latest.json': '{}',
    '_redirects': '# comment\n/app/* /200 200\n',
    '_headers': [
      '# comment',
      '/*',
      '  X-Content-Type-Options: nosniff',
      '',
      '/_nuxt/*',
      '  Cache-Control: immutable',
      '/_nuxt/builds/*',
      '  ! Cache-Control',
      '  Cache-Control: no-cache',
      '/*.md',
      '  Link: </llms.txt>; rel="describedby"',
      '  Vary: Accept',
    ].join('\r\n'),
  })
  serve = await serveFrontend(site)
})

afterAll(() => rm(root, { recursive: true }))

describe('frontend of the Node server', () => {
  it('serves pages, nested ones too', async () => {
    for (const [path, text] of [
      ['/', 'home'],
      ['/test', 'test'],
      ['/blog/post?a=1', 'post'],
    ]) {
      const res = await get(path!)
      expect(res.status).toBe(200)
      expect(res.headers.get('Content-Type')).toContain('text/html')
      await expect(res.text()).resolves.toBe(text)
    }
  })

  it('serves the app for rewritten paths, and the 404 page for unknown ones', async () => {
    const rewritten = await get('/app/abc')
    expect(rewritten.status).toBe(200)
    await expect(rewritten.text()).resolves.toBe('app')

    const { headers } = await get('/404')
    const missing = await get('/nope', {
      headers: {
        'If-None-Match': headers.get('ETag')!,
        'Range': 'bytes=0-1',
      },
    })
    expect(missing.status).toBe(404)
    await expect(missing.text()).resolves.toBe('not found page')
  })

  it('leaves the API, other methods and missing scripts to the backend', async () => {
    for (const path of [
      '/api',
      '/api/dummy/hello',
      '/_nuxt/gone.js',
      '/_headers',
      '/_redirects',
    ])
      expect((await get(path)).status, path).toBe(418)
    expect((await get('/', { method: 'POST' })).status).toBe(418)
    expect((await get('/apiary')).status).toBe(404)
  })

  it('applies `_headers`', async () => {
    const page = (await get('/')).headers
    expect(page.get('X-Content-Type-Options')).toBe('nosniff')
    expect(page.get('Cache-Control')).toBe('public, max-age=0, must-revalidate')
    expect((await get('/_nuxt/a.js')).headers.get('Cache-Control')).toBe('immutable')
    expect((await get('/_nuxt/builds/latest.json')).headers.get('Cache-Control')).toBe('no-cache')

    const markdown = (await get('/notes.md')).headers
    expect(markdown.get('Link')).toBe('</llms.txt>; rel="describedby"')
    expect(markdown.get('Vary')).toBe('Accept-Encoding, Accept')
  })

  it('drops a trailing slash, but never redirects to another site', async () => {
    const res = await get('/test/?a=1')
    expect(res.status).toBe(307)
    expect(res.headers.get('Location')).toBe('/test?a=1')
    expect((await get('//evil.example/')).headers.get('Location')).toBeNull()
  })

  it('serves nothing outside its folder', async () => {
    for (const path of [
      '/..%2fsecret.txt',
      '/%2e%2e/secret.txt',
      '/..%5csecret.txt',
      '/.env',
      '/%2eenv',
    ])
      await expect((await get(path)).text(), path).resolves.not.toBe('secret')
  })

  it('refuses redirects it does not support', async () => {
    const dir = join(root, 'redirects')
    await write({ _redirects: '/old /new 301' }, dir)
    await expect(serveFrontend(dir)).rejects.toThrow('/old /new 301')
  })

  it('works without a built frontend', async () => {
    serve = await serveFrontend(join(root, 'missing'))
    expect((await get('/api')).status).toBe(418)
    expect((await get('/')).status).toBe(404)
  })
})
