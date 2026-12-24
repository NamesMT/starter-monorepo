#!/usr/bin/env node
/**
 * Turns a fresh copy of the template into your project: `pnpm run init`.
 *
 * Asks for what it needs, or takes it from flags without asking when `--name` is given:
 *   pnpm run init --name my-app [--url https://my-app.com] [--no-chat]
 */
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import readline from 'node:readline/promises'
import { parseArgs } from 'node:util'

const root = path.resolve(import.meta.dirname, '..')
const TEMPLATE_REPO = 'https://github.com/NamesMT/starter-monorepo'

function run(command, ...args) {
  return execFileSync(command, args, { cwd: root, encoding: 'utf8' })
}

function fail(message) {
  console.error(`[init] ${message}`)
  process.exit(1)
}

/** The name is also the Cloudflare Worker's, which allows only these characters. */
function parseName(input) {
  if (!/^[a-z0-9](?:[a-z0-9-]{0,52}[a-z0-9])?$/.test(input))
    throw new Error('use lowercase letters, digits and dashes for the name, at most 54')
  if (fs.existsSync(path.join(root, 'apps', input)))
    throw new Error(`apps/${input} already has this name`)
  return input
}

function parseUrl(input) {
  const url = URL.parse(input)
  if (url?.protocol !== 'https:' || url.href !== `${url.origin}/`)
    throw new Error('the address must look like https://my-app.com')
  return url.origin
}

async function askAll() {
  const prompt = readline.createInterface({ input: process.stdin, output: process.stdout })
  const ask = async (question, parse) => {
    while (true) {
      try {
        return parse((await prompt.question(question)).trim())
      }
      catch (error) {
        if (error.name === 'AbortError')
          throw error
        console.log(`  ${error.message}`)
      }
    }
  }
  const answers = {
    name: await ask('Project name: ', parseName),
    url: await ask('Production address (empty to set it later): ', input => input && parseUrl(input)),
    chat: await ask('Keep AI chat? [Y/n] ', (input) => {
      if (!/^(?:y|yes|n|no)?$/i.test(input))
        throw new Error('answer y or n')
      return !/^n/i.test(input)
    }),
  }
  prompt.close()
  return answers
}

function readFlags() {
  const { values } = parseArgs({
    allowNegative: true,
    options: {
      chat: { type: 'boolean', default: true },
      name: { type: 'string' },
      url: { type: 'string' },
    },
  })
  if (values.name === undefined) {
    if (process.argv.length > 2 || !process.stdin.isTTY)
      throw new Error('--name is required')
    return undefined
  }
  return {
    chat: values.chat,
    name: parseName(values.name),
    url: values.url && parseUrl(values.url),
  }
}

/** The project's own GitHub address, unless it is still a clone of the template. */
function findRepo() {
  let remote = ''
  try {
    remote = run('git', 'config', '--get', 'remote.origin.url').trim()
  }
  catch {}
  const [, slug] = remote.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/) ?? []
  const repo = slug && `https://github.com/${slug}`
  return repo?.toLowerCase() === TEMPLATE_REPO.toLowerCase()
    ? undefined
    : repo
}

let status
try {
  status = run('git', 'status', '--porcelain')
}
catch {
  fail('this needs a git repository: run `git init`, then commit the files')
}
if (status.trim() || !run('git', 'ls-files', 'package.json').trim())
  fail('commit or stash everything first, so that this can be undone')

let answers
try {
  answers = readFlags() ?? await askAll()
}
catch (error) {
  fail(error.name === 'AbortError'
    ? 'cancelled, nothing changed'
    : error.message)
}

const { name, chat } = answers
const url = answers.url || `https://${name}.example.com`
const repo = findRepo() ?? `https://github.com/your-org/${name}`

const replacements = new Map([
  [TEMPLATE_REPO, repo],
  ['https://starter-monorepo.isthe.top', url],
  ['"CONVEX_URL": "https://amiable-octopus-367.convex.cloud"', '"CONVEX_URL": ""'],
  ['dazzling-panther-382', 'YOUR-DEV-DEPLOYMENT'],
  ['client_01JW6JMTP3CCKVBR5V7K8BT6R4', 'YOUR_WORKOS_CLIENT_ID'],
  ['© 2025 NamesMT.', `© ${new Date().getFullYear()} ${name}.`],
  ['<h1>Starter Monorepo</h1>', `<h1>${name}</h1>`],
  ['`init.mjs` turns the template into a project, ', ''],
  ['starter-monorepo', name],
])
// One pass, so that inserted text is not replaced again.
const templateText = new RegExp([
  ...replacements.keys(),
].map(RegExp.escape).join('|'), 'g')
const initLines = /^.*(?:`pnpm run init`|"init": "node scripts).*\r?\n/gm

// It lists what it could not remove; the rest of the setup is still worth doing.
const clean = chat || spawnSync(process.execPath, ['scripts/remove-chat.mjs'], {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
}).status === 0

// The changelog and the agent prompt are about the template itself.
const files = run('git', 'ls-files', '-z', '--', ':!CHANGELOG.md', ':!INIT_PROMPT*.md').split('\0')
for (const file of files) {
  const target = path.join(root, file)
  if (!file || !fs.existsSync(target))
    continue
  const text = fs.readFileSync(target, 'utf8')
  const next = text.replace(initLines, '').replace(templateText, match => replacements.get(match))
  if (next !== text)
    fs.writeFileSync(target, next)
}

for (const entry of ['.github/workflows/init.yml', 'scripts/init.mjs'])
  fs.rmSync(path.join(root, entry), { force: true })

console.log('[init] files are ready, installing dependencies')
const pnpm = (...args) => execFileSync('pnpm', args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
let installed = true
try {
  pnpm('install', '--no-frozen-lockfile')
  // The name is also a translation, and pnpm skips this when no dependency changed.
  pnpm('--filter=@local/locales', 'run', 'postinstall')
}
catch {
  installed = false
}

const problems = [
  ...clean
    ? []
    : ['remove by hand what [remove-chat] listed above'],
  ...installed
    ? []
    : ['installing dependencies failed: see above, then run `pnpm install --no-frozen-lockfile`'],
]
if (problems.length)
  process.exitCode = 1

console.log(`
${problems.length
  ? `[init] ${name} is not ready yet:\n${problems.map(problem => `  - ${problem}`).join('\n')}\nThen review`
  : `[init] ${name} is ready${chat ? '' : ', without AI chat'}. Review`} it with \`git diff\` and commit.

Set before deploying:
${answers.url
  ? ''
  : `  - your address, in place of ${url} (wrangler.jsonc, apps/frontend/.env.prod)\n`}  - your Convex address, if you use it (CONVEX_URL in wrangler.jsonc, NUXT_PUBLIC_CONVEX_URL in apps/frontend/.env.prod)
  - the two cookie secrets (apps/backend/README.md)
${repo.includes('/your-org/')
  ? `  - your repository, in place of ${repo}\n`
  : ''}
\`INIT_PROMPT.md\` helps an AI agent with the rest, such as removing demo apps or SST. Delete it when you are done.`)
