import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, it } from 'vitest'

/** Runs the real script in a folder of its own, with a stand-in for Convex's CLI that notes its calls. */
const app = resolve(import.meta.dirname, '..')
let folder: string

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dev-auth-'))
  copyFileSync(join(app, 'dev-auth.ts'), join(folder, 'dev-auth.ts'))
  writeFileSync(join(folder, 'package.json'), '{ "type": "module" }')
  symlinkSync(join(app, 'node_modules'), join(folder, 'node_modules'), 'junction')
  writeFileSync(join(folder, 'convex'), `#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
const { CONVEX_DEPLOYMENT, CONVEX_AGENT_MODE, CONVEX_DEPLOY_KEY } = process.env
appendFileSync('calls', JSON.stringify([process.argv.slice(2, 4).join(' '), CONVEX_DEPLOYMENT, CONVEX_AGENT_MODE, CONVEX_DEPLOY_KEY]) + '\\n')
if (process.argv[2] === 'init')
  appendFileSync('.env.local', process.env.WRITES ?? '')
`)
  chmodSync(join(folder, 'convex'), 0o755)
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

function prepare({ shell = {}, ...files }: { 'shell'?: Record<string, string>, '.env'?: string, '.env.local'?: string }) {
  for (const [name, text] of Object.entries(files))
    writeFileSync(join(folder, name), `${text}\n`)

  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('CONVEX_')))
  const { status, stderr } = spawnSync('tsx', ['dev-auth.ts'], {
    cwd: folder,
    encoding: 'utf8',
    env: {
      ...env,
      PATH: [
        folder,
        resolve(app, '../../node_modules/.bin'),
        env.PATH,
      ].join(delimiter),
      ...shell,
    },
  })
  const calls = join(folder, 'calls')
  return {
    status,
    stderr,
    calls: existsSync(calls)
      ? readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line))
      : [],
  }
}

const HERE = 'anonymous:anonymous-agent'

it.skipIf(process.platform === 'win32').each([
  [
    'a cloud deployment in the shell',
    {
      'shell': { CONVEX_DEPLOYMENT: 'dev:foo-1' },
      '.env.local': `CONVEX_DEPLOYMENT=${HERE}`,
    },
  ],
  [
    'a cloud deployment that the shell hides',
    {
      'shell': { CONVEX_DEPLOYMENT: HERE },
      '.env.local': 'CONVEX_DEPLOYMENT=dev:foo-1',
    },
  ],
  [
    'a cloud deployment that an empty variable hides',
    {
      'shell': { CONVEX_DEPLOYMENT: '' },
      '.env.local': 'CONVEX_DEPLOYMENT=dev:foo-1',
    },
  ],
  [
    'a cloud deployment in .env',
    { '.env': 'CONVEX_DEPLOYMENT=dev:foo-1' },
  ],
  [
    'a cloud deployment that calls itself anonymous',
    { '.env.local': 'CONVEX_DEPLOYMENT=anonymous:foo-1' },
  ],
  [
    'a token in the shell',
    {
      'shell': { CONVEX_DEPLOYMENT_TOKEN: 'x' },
      '.env.local': `CONVEX_DEPLOYMENT=${HERE}`,
    },
  ],
  [
    'a key in .env',
    { '.env': 'CONVEX_DEPLOY_KEY=x', '.env.local': `CONVEX_DEPLOYMENT=${HERE}` },
  ],
])('dev:auth refuses %s', (_name, setup) => {
  const { status, stderr, calls } = prepare(setup)

  expect(stderr).toContain('needs a Convex deployment on this machine')
  expect(status).toBe(1)
  expect(calls).toEqual([])
})

it.skipIf(process.platform === 'win32')('dev:auth calls Convex only for the deployment on this machine', () => {
  const { status, calls } = prepare({
    shell: { WRITES: `CONVEX_DEPLOYMENT=${HERE}` },
  })

  expect(status).toBe(0)
  // Empty, so that the CLI takes nothing else from its files.
  expect(calls[0]).toEqual(['init', '', 'anonymous', ''])
  expect(calls.length).toBeGreaterThan(2)
  expect(calls.slice(1).every(([, deployment]) => deployment === HERE)).toBe(true)
})

it.skipIf(process.platform === 'win32')('dev:auth stops if Convex chose a deployment elsewhere', () => {
  const { status, calls } = prepare({
    shell: { WRITES: 'CONVEX_DEPLOYMENT=dev:foo-1' },
  })

  expect(status).toBe(1)
  expect(calls).toHaveLength(1)
})
