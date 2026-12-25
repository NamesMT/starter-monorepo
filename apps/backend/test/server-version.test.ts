import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'

const script = resolve(import.meta.dirname, '../scripts/server-version.mjs')
const root = await mkdtemp(join(tmpdir(), 'server-version-'))
const server = join(root, 'apps/backend/dist/server')
const site = join(root, 'apps/frontend/.output/public')

async function build(text: string) {
  await writeFile(join(server, 'node.mjs'), `
    if (process.env.PORT_IN_USE)
      throw new Error('listen EADDRINUSE')
    console.log('${text}', import.meta.dirname)
  `)
  await writeFile(join(site, 'index.html'), text)
}
const release = () => execFileSync(process.execPath, [script], { cwd: root, stdio: 'pipe' })
/** Starts the current version, and returns what it printed and its folder. */
function start(env = {}) {
  const [text = '', dir = ''] = execFileSync(process.execPath, [
    join(root, '.server/current.mjs'),
  ], {
    encoding: 'utf8',
    stdio: 'pipe',
    env: {
      ...process.env,
      ...env,
    },
  }).trim().split(' ')
  return {
    text,
    page: join(dir, '../../../frontend/.output/public/index.html'),
  }
}

beforeAll(async () => {
  await mkdir(server, { recursive: true })
  await mkdir(site, { recursive: true })
})
afterAll(() => rm(root, { recursive: true }))

it('keeps the running version complete until the next one is ready', async () => {
  await build('v1')
  release()
  const v1 = start()
  expect(v1.text).toBe('v1')

  // Emptied by a build that then failed
  await rm(site, { recursive: true })
  expect(release).toThrow()
  await expect(readFile(v1.page, 'utf8')).resolves.toBe('v1')
  expect(start().text).toBe('v1')

  await mkdir(site)
  for (const text of ['v2', 'v3']) {
    await build(text)
    release()
  }
  // Still running, on the port the next one needs
  expect(() => start({ PORT_IN_USE: '1' })).toThrow('EADDRINUSE')
  await expect(readFile(v1.page, 'utf8')).resolves.toBe('v1')

  const v3 = start()
  expect(v3.text).toBe('v3')
  await expect(readFile(v3.page, 'utf8')).resolves.toBe('v3')
  expect(existsSync(v1.page)).toBe(false)
  expect(await readdir(join(root, '.server'))).toHaveLength(3)

  // Back to the version before
  const current = join(root, '.server/current.mjs')
  await writeFile(current, (await readFile(current, 'utf8')).replace(/\['(\d+)', '(\d+)'\]/, `['$2', '$1']`))
  expect(start().text).toBe('v2')
})
