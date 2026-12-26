import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { staticMiddleware } from 'srvx/static'

const notFound = () => new Response(null, { status: 404 })

/** `*` matches anything, as in Cloudflare's files. */
const toPattern = (path: string) => new RegExp(`^${path.split('*').map(RegExp.escape).join('.*')}$`)

/** Without comments and empty lines. A missing file has no lines. */
async function readLines(file: string) {
  const text = await readFile(file, 'utf8').catch(() => '')
  return text.split(/\r?\n/).filter(line => /^\s*[^#\s]/.test(line))
}

async function readHeaderRules(file: string) {
  const rules: { pattern: RegExp, headers: string[] }[] = []
  for (const line of await readLines(file)) {
    if (/^\s/.test(line)) {
      rules.at(-1)?.headers.push(line.trim())
    }
    else {
      rules.push({
        pattern: toPattern(line.trim()),
        headers: [],
      })
    }
  }
  return rules
}

async function readRewrites(file: string) {
  const lines = await readLines(file)
  return lines.map((line) => {
    const [from = '', to = '', status] = line.trim().split(/\s+/)
    if (status !== '200' || !/^\/[^:]*$/.test(to))
      throw new Error(`_redirects: this server only supports rewrites to a page (status 200), not "${line}"`)
    return {
      pattern: toPattern(from),
      to,
    }
  })
}

/**
 * Serves the generated frontend like Cloudflare does, by the same `_headers` and `_redirects`.
 * Requests for the API go to `next`.
 */
export async function serveFrontend(dir: string): Promise<(request: Request, next: () => Response | Promise<Response>) => Promise<Response>> {
  const files = staticMiddleware({ dir })
  const headerRules = await readHeaderRules(join(dir, '_headers'))
  const rewrites = await readRewrites(join(dir, '_redirects'))

  const servePage = (path: string, { url, method }: Request, headers: Headers) =>
    files(new Request(new URL(path, url), { method, headers }), notFound)

  async function respond(request: Request, { pathname, search }: URL) {
    const file = await files(request, notFound)
    if (file.status !== 404)
      return file

    const rewrite = rewrites.find(({ pattern }) => pattern.test(pathname))
    if (rewrite)
      return servePage(rewrite.to, request, request.headers)

    // Not the page: a browser would try to run it as a script, and may cache it.
    if (pathname.startsWith('/_nuxt/'))
      return undefined

    // `/test/` is `/test`. Not for `//host/`, which would lead to another site.
    if (/^\/[^/\\].*\/$/.test(pathname)) {
      return new Response(null, {
        status: 307,
        headers: { Location: pathname.replace(/\/+$/, '') + search },
      })
    }

    // Only this header: a condition or range would replace the page with an empty or partial answer.
    const { body, headers } = await servePage('/404', request, new Headers({
      'accept-encoding': request.headers.get('accept-encoding') ?? '',
    }))
    return new Response(body, { status: 404, headers })
  }

  return async (request, next) => {
    const url = new URL(request.url)
    if (!['GET', 'HEAD'].includes(request.method) || /^\/(?:api(?:\/|$)|_headers$|_redirects$)/.test(url.pathname))
      return next()

    const response = await respond(request, url)
    if (!response)
      return next()

    // Without this, browsers guess from a page's age how long to keep it.
    response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate')
    for (const { pattern, headers } of headerRules) {
      if (!pattern.test(url.pathname))
        continue
      for (const header of headers) {
        const [name = '', ...value] = header.split(':')
        if (name.startsWith('!'))
          response.headers.delete(name.slice(1).trim())
        else if (name.toLowerCase() === 'vary')
          response.headers.append(name, value.join(':').trim())
        else
          response.headers.set(name, value.join(':').trim())
      }
    }
    return response
  }
}
