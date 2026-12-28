#!/usr/bin/env node
/**
 * Turns a fresh copy of the template into your project: `pnpm run init`.
 *
 * Asks for what it needs, or takes it from flags without asking when `--name` is given:
 *   pnpm run init --name my-app [--scope my-org] [--url https://my-app.com] [--no-chat]
 *   pnpm run init --preset packages --name my-libs [--scope my-org]
 *   node scripts/init.mjs --from ../my-app/.template.json
 *
 * The last one repeats the answers of an earlier project, on the commit of the template that it should be
 * updated to: see "Update from the template" in docs/WORKFLOWS.md.
 *
 * `node scripts/init.mjs` does the same without pnpm installing the template's dependencies first.
 *
 * `scripts/init/<preset>/` holds the files that replace the template's own.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { randomInt } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import readline from 'node:readline/promises'
import { parseArgs } from 'node:util'
import { filterSections, pruneCatalog, readDependencies } from './workspace-yaml.mjs'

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
  for (const folder of ['apps', 'packages']) {
    if (fs.existsSync(path.join(root, folder, input)))
      throw new Error(`${folder}/${input} already has this name`)
  }
  return input
}

function parseScope(input) {
  const scope = input.replace(/^@/, '')
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(scope))
    throw new Error('use lowercase letters, digits, dashes, dots and underscores for the scope, like @my-org')
  if (scope === 'local')
    throw new Error('@local is the scope of the packages that are never published')
  return `@${scope}`
}

function parsePreset(input) {
  if (!['web', 'packages'].includes(input))
    throw new Error('choose web or packages')
  return input
}

function parseUrl(input) {
  const url = URL.parse(input)
  if (url?.protocol !== 'https:' || url.href !== `${url.origin}/`)
    throw new Error('the address must look like https://my-app.com')
  return url.origin
}

const normalize = entry => path.posix.normalize(String(entry)).replace(/\/$/, '')

/** Paths of the project that updates leave alone, in the spelling of the project. */
function parseSkip(paths) {
  if (!Array.isArray(paths) || !paths.every(entry => /^(?!\.\.?(?:\/|$)|\.git(?:\/|$)|\/)[^\\:]+$/.test(normalize(entry))))
    throw new Error('skip must list files and folders of the project, like ["packages/sample-npm"]')
  return paths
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
  const preset = await ask(
    'What are you building?\n  1. A web app, with an API and shared packages (default)\n  2. Only packages, for npm or crates.io\n> ',
    input => parsePreset({ '': 'web', '1': 'web', '2': 'packages' }[input] ?? input),
  )
  const name = await ask('Project name: ', parseName)
  const answers = {
    preset,
    name,
    scope: await ask(`npm scope of the packages you publish [@${name}]: `, input => parseScope(input || name)),
    ...preset === 'web' && {
      url: await ask('Production address (empty to set it later): ', input => input && parseUrl(input)),
      chat: await ask('Keep AI chat? [Y/n] ', (input) => {
        if (!/^(?:y|yes|n|no)?$/i.test(input))
          throw new Error('answer y or n')
        return !/^n/i.test(input)
      }),
    },
  }
  prompt.close()
  return answers
}

function readFlags() {
  const { values: flags } = parseArgs({
    allowNegative: true,
    options: {
      chat: { type: 'boolean' },
      from: { type: 'string' },
      name: { type: 'string' },
      preset: { type: 'string', default: 'web' },
      scope: { type: 'string' },
      url: { type: 'string' },
    },
  })
  const values = flags.from
    ? {
        ...flags,
        ...JSON.parse(fs.readFileSync(flags.from, 'utf8')),
      }
    : flags
  if (values.name === undefined) {
    if (process.argv.length > 2 || !process.stdin.isTTY)
      throw new Error('--name is required')
    return undefined
  }
  const preset = parsePreset(values.preset)
  if (preset !== 'web' && (values.chat ?? values.url) !== undefined)
    throw new Error('--chat and --url are only for the web preset')
  const name = parseName(values.name)
  return {
    preset,
    name,
    scope: parseScope(values.scope ?? name),
    url: values.url && parseUrl(values.url),
    chat: values.chat ?? true,
    repo: values.repo,
    rateLimitId: values.rateLimitId,
    skip: values.skip && parseSkip(values.skip),
    isUpdate: flags.from !== undefined,
  }
}

let remote = ''
try {
  remote = run('git', 'config', '--get', 'remote.origin.url').trim()
}
catch {}

/** The project's own GitHub address, unless it is still a clone of the template. */
function findRepo() {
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

const { preset, name, scope, chat } = answers

// Git ignores these and could not bring them back.
if (preset === 'packages') {
  const settings = run('git', 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '--', 'apps', 'locals')
    .split('\n')
    .filter(file => /\/\.(?:env|dev\.vars)[^/]*$/.test(file))
  if (settings.length)
    fail(`these settings would be deleted. Move them away first:\n${settings.map(file => `  - ${file}`).join('\n')}`)
}

const url = answers.url || `https://${name}.example.com`
const repo = answers.repo ?? findRepo() ?? `https://github.com/your-org/${name}`
// Projects of one Cloudflare account must not share their rate limit counts.
const rateLimitId = answers.rateLimitId ?? String(randomInt(100_000, 1_000_000_000))
const record = {
  template: TEMPLATE_REPO,
  version: JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version,
  // Unknown in a copy, whose first commit is its own.
  commit: answers.isUpdate || (remote && !findRepo())
    ? run('git', 'rev-parse', 'HEAD').trim()
    : undefined,
  preset,
  name,
  scope,
  repo,
  ...preset === 'web' && {
    url: answers.url || undefined,
    chat,
    rateLimitId,
  },
  skip: answers.skip,
}
const problems = []

/** Checked out by Git for Windows, files usually have CRLF line endings. */
function edit(file, change) {
  const target = path.join(root, file)
  const raw = fs.readFileSync(target, 'utf8')
  const text = change(raw.replaceAll('\r\n', '\n'))
  fs.writeFileSync(target, raw.includes('\r\n')
    ? text.replaceAll('\n', '\r\n')
    : text)
}

function editJson(file, change) {
  edit(file, (text) => {
    const data = JSON.parse(text)
    change(data)
    return `${JSON.stringify(data, null, 2)}\n`
  })
}

function remove(...entries) {
  for (const entry of entries)
    fs.rmSync(path.join(root, entry), { recursive: true, force: true })
}

/** Removes what the template has in the folder, except these. Files that git ignores there are yours. */
function keepOnly(folder, ...entries) {
  const tracked = run('git', 'ls-files', '-z', '--', folder).split('\0').filter(Boolean)
  for (const entry of new Set(tracked.map(file => path.posix.relative(folder, file).split('/')[0]))) {
    if (!entries.includes(entry))
      remove(path.join(folder, entry))
  }
}

const pickKeys = (object, keep) => Object.fromEntries(Object.entries(object).filter(([key]) => keep(key)))

/** Neutral texts for the site, in place of the ones that describe the template. */
function resetSiteTexts() {
  const description = 'Describe your project here.'
  const replace = (file, ...changes) => edit(file, text => changes.reduce((current, [find, replacement]) => {
    if (!find.test(current))
      problems.push(`write your own text in ${file}, where it had ${find}`)
    return current.replace(find, () => replacement)
  }, text))

  for (const sheet of ['nuxtSiteConfig', 'pages.home']) {
    edit(`locals/locales/src/sheets/frontend/${sheet}.csv`, (text) => {
      const languages = text.split('\n', 1)[0].split(',').length - 2
      const rows = {
        'nuxtSiteConfig.description': description,
        'nuxtSiteConfig.name': name,
        'pages.home.hero.description': description,
        'pages.home.hero.title': name,
      }
      return text.split('\n').flatMap((line) => {
        const key = line.split(',', 1)[0]
        // The title of the template's own home page
        if (key === 'pages.home.metaTitle')
          return []
        // Only English, the first language: an empty one shows it, also after you change it.
        return key in rows
          ? `${key},,${rows[key]}${','.repeat(languages - 1)}`
          : line
      }).join('\n')
    })
  }
  edit('apps/frontend/app/pages/index.vue', text => text.replaceAll('pages.home.metaTitle', 'pages.home.title'))
  // Without it, the site writes its own.
  remove('apps/frontend/public/llms.txt')
  replace('apps/frontend/nuxt.config.ts', [/^ {2}description: '.*',$/m, `  description: '${description}',`])
  replace('apps/frontend/app/components/layouts/default/DefaultFooter.vue', [/(?<=getFullYear\(\) \}\} )NamesMT/, name])
}

/**
 * Keeps `packages/`, the release workflow and what checks them. The lockfile starts over: pnpm would
 * keep optional peers that only the web app brought in, such as Sass for Vite.
 */
function keepOnlyPackages() {
  keepOnly('.', '.devcontainer', '.github', '.gitignore', '.vscode', 'AGENTS.md', 'Cargo.lock', 'Cargo.toml', 'LICENSE', 'README.md', 'eslint.config.js', 'locals', 'package.json', 'packages', 'pnpm-workspace.yaml', 'renovate.json', 'rust-toolchain.toml', 'scripts', 'turbo.json')
  keepOnly('.github', 'workflows')
  keepOnly('.github/workflows', 'quickcheck.yml', 'release.yml')
  // Its last jobs test the apps.
  edit('.github/workflows/quickcheck.yml', text => text.replace(/\n+ {2}# [^\n]*\n {2}services:\n[\s\S]*/, '\n'))
  keepOnly('.vscode', 'extensions.json', 'settings.json')
  keepOnly('locals', 'tsconfig')
  keepOnly('locals/tsconfig', 'base.tsconfig.json', 'package.json')
  keepOnly('scripts', 'release-target.mjs', 'verify-release.mjs', 'with-rust.mjs', 'workspace-yaml.mjs')

  editJson('locals/tsconfig/package.json', manifest => delete manifest.devDependencies)
  editJson('package.json', (manifest) => {
    const scripts = [
      'build',
      'check',
      'lint',
      'lint:fix',
      'lint:root',
      'prepare',
      'quickcheck',
      'release:check',
      'repo-release',
      'rust:install',
      'test',
      'test:types',
    ]
    const tools = [
      '@antfu/eslint-config',
      '@types/node',
      'eslint',
      'lint-staged',
      'publint',
      'repo-release',
      'semver',
      'simple-git-hooks',
      'turbo',
      'typescript',
    ]
    delete manifest.dependencies
    manifest.scripts = pickKeys(manifest.scripts, key => scripts.includes(key))
    // Quick to build here, and publint then checks every package.
    manifest.scripts.check = manifest.scripts.check.replace(' --continue', ' build --continue')
    manifest.scripts.build = 'turbo run build'
    manifest.scripts['lint:root'] = manifest.scripts['lint:root'].replace(' --ignore-pattern "apps/*/"', '')
    manifest.devDependencies = pickKeys(manifest.devDependencies, key => tools.includes(key))
  })

  const dependencies = readDependencies(root)
  const builds = ['esbuild', 'simple-git-hooks', 'unrs-resolver']
  filterSections(root, {
    allowBuilds: name => builds.includes(name),
    minimumReleaseAgeExclude: entry => dependencies.has(entry.replace(/(?<=.)@.*/, '')),
    overrides: () => false,
    packages: name => name !== 'apps/*',
  })
  pruneCatalog(root)
  // Without it, a package that forgets to declare a dependency fails here and not at its users.
  edit('pnpm-workspace.yaml', text => text.replace(/^shamefullyHoist: .*\n/m, ''))
}

// It lists what it could not remove; the rest of the setup is still worth doing.
if (preset === 'web' && !chat && spawnSync(process.execPath, ['scripts/remove-chat.mjs'], {
  cwd: root,
  stdio: ['ignore', 'ignore', 'inherit'],
}).status !== 0) {
  problems.push('remove by hand what [remove-chat] listed above')
}

// Before the removals, which include these files.
fs.cpSync(path.join(root, 'scripts/init', preset), root, { recursive: true })
if (preset === 'packages') {
  // The only part of the document that these projects need.
  const workflows = fs.readFileSync(path.join(root, 'docs/WORKFLOWS.md'), 'utf8').replaceAll('\r\n', '\n')
  const [update] = workflows.match(/^## Update from the template\n[\s\S]+?(?=\n## )/m)
  edit('README.md', text => `${text}\n${update}`)
}
remove('.github/readme', '.github/workflows/init.yml', 'CHANGELOG.md', 'scripts/init', 'scripts/init.mjs')
// The samples have releases of their own, a new project has none.
for (const folder of fs.readdirSync(path.join(root, 'packages')).map(name => `packages/${name}`)) {
  if (!fs.existsSync(path.join(root, folder, 'package.json')))
    continue
  remove(`${folder}/CHANGELOG.md`)
  editJson(`${folder}/package.json`, (manifest) => {
    manifest.version = '0.0.0'
  })
}
for (const file of ['packages/sample-rust/Cargo.toml', 'packages/sample-rust-depends/Cargo.toml', 'Cargo.lock']) {
  edit(file, text => text
    .replace(/(name = "starter-monorepo(?:-depends)?"\nversion = )"[^"]*"/g, '$1"0.0.0"')
    .replace(/(starter-monorepo = .*version = )"[^"]*"/, '$1"0"'))
}
if (preset === 'packages')
  keepOnlyPackages()
else
  resetSiteTexts()
editJson('package.json', (manifest) => {
  manifest.version = '0.0.0'
  delete manifest.scripts.init
})

const replacements = new Map([
  [TEMPLATE_REPO, repo],
  ['https://starter-monorepo.namesmt.com', url],
  ['"CONVEX_URL": "https://amiable-octopus-367.convex.cloud"', '"CONVEX_URL": ""'],
  ['dazzling-panther-382', 'YOUR-DEV-DEPLOYMENT'],
  ['client_01JW6JMTP3CCKVBR5V7K8BT6R4', 'YOUR_WORKOS_CLIENT_ID'],
  ['"namespace_id": "34501"', `"namespace_id": "${rateLimitId}"`],
  ['@namesmt/starter-monorepo', `${scope}/sample-npm`],
  ['starter-monorepo', name],
  ['../my-app', `../${name}`],
])
// The names of a crate can't start with a digit, and its identifier has no dashes.
const crateName = name.replace(/^(?=\d)/, 'app-')
replacements.set('starter_monorepo', crateName.replaceAll('-', '_'))
for (const suffix of ['', '-depends'])
  replacements.set(`\`starter-monorepo${suffix}\` on crates.io`, `\`${crateName}${suffix}\` on crates.io`)
// One pass, so that inserted text is not replaced again.
const templateText = new RegExp([
  ...replacements.keys(),
].map(RegExp.escape).join('|'), 'g')
const initLines = /^.*`(?:pnpm run init|init\.mjs)`.*\r?\n/gm

for (const file of run('git', 'ls-files', '-z').split('\0')) {
  const target = path.join(root, file)
  if (!file || !fs.existsSync(target))
    continue
  const text = fs.readFileSync(target, 'utf8')
  const next = text.replace(initLines, '').replace(templateText, match => match === 'starter-monorepo' && (file === 'Cargo.lock' || file.startsWith('packages/sample-rust'))
    ? crateName
    : replacements.get(match))
  if (next !== text)
    fs.writeFileSync(target, next)
}
// Cargo refuses a lockfile that is not sorted by name.
edit('Cargo.lock', (text) => {
  const [head, ...packages] = text.trimEnd().split('\n\n')
  const nameOf = entry => entry.match(/name = "(.*)"/)[1]
  packages.sort((a, b) => nameOf(a) < nameOf(b)
    ? -1
    : 1)
  return `${[head, ...packages].join('\n\n')}\n`
})

// After the replacements, because it names the template.
fs.writeFileSync(path.join(root, '.template.json'), `${JSON.stringify(record, null, 2)}\n`)

console.log('[init] files are ready, installing dependencies')
const pnpm = (...args) => execFileSync('pnpm', args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' })
try {
  // pnpm would remove what is installed for the web app, but on Windows gives up at the first file in use.
  if (preset === 'packages') {
    for (const folder of [
      '.',
      'locals/tsconfig',
      ...fs.readdirSync(path.join(root, 'packages')).map(name => `packages/${name}`),
    ]) {
      fs.rmSync(path.join(root, folder, 'node_modules'), {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      })
    }
  }
  pnpm('install', '--no-frozen-lockfile')
  // The name is also a translation, and pnpm skips this when no dependency changed.
  if (preset === 'web')
    pnpm('--filter=@local/locales', 'run', 'postinstall')
}
catch (error) {
  console.error(error.message)
  problems.push('installing dependencies failed: see above, then run `pnpm install --no-frozen-lockfile`')
}
try {
  // The new scope can change the order that dependencies and imports are sorted in.
  pnpm('exec', 'eslint', '--fix', 'packages', 'pnpm-workspace.yaml')
}
catch {
  problems.push('some files have lint errors: see `pnpm run lint`')
}

// As they were in the last update, so that Git finds nothing to merge there.
for (const entry of (answers.skip ?? []).map(normalize)) {
  remove(entry)
  if (spawnSync('git', ['cat-file', '-e', `template:${entry}`], { cwd: root }).status === 0)
    run('git', 'checkout', '-q', 'template', '--', entry)
}

if (problems.length)
  process.exitCode = 1

const steps = [
  ...preset === 'web'
    ? [
        ...answers.url
          ? []
          : [`your address, in place of ${url} (wrangler.jsonc, apps/frontend/.env.prod)`],
        'your Convex address, if you use it (CONVEX_URL in wrangler.jsonc, NUXT_PUBLIC_CONVEX_URL in apps/frontend/.env.prod)',
        'the two cookie secrets (docs/DEPLOY.md)',
        'your own texts for the home page and search engines (`nuxtSiteConfig.*` and `pages.home.*` in locals/locales/src/sheets/frontend/nuxtSiteConfig.csv and pages.home.csv)',
      ]
    : [],
  ...repo.includes('/your-org/')
    ? [`your repository, in place of ${repo}`]
    : [],
  'your license: LICENSE and packages/*/LICENSE, and the `license` field of published packages',
]
console.log(`
${problems.length
  ? `[init] ${name} is not ready yet:\n${problems.map(problem => `  - ${problem}`).join('\n')}\nThen review`
  : `[init] ${name} is ready${preset === 'web' && !chat
    ? ', without AI chat'
    : ''}. Review`} it with \`git diff\`, and commit it before you change anything: updates from the template start from that commit.

Set before you ${preset === 'web'
  ? 'deploy or publish'
  : 'publish'}:
${steps.map(step => `  - ${step}`).join('\n')}

${preset === 'web'
  ? 'Start it with `pnpm run dev:noConvex`. To remove more, such as a demo app or SST, see "Removing parts" in docs/WORKFLOWS.md.'
  : 'Add and release packages: see packages/README.md.'}`)
