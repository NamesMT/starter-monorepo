#!/usr/bin/env node
/**
 * Removes AI chat from the project and keeps Convex, with its task list demo.
 *
 * Works at any time, but expects the files as the template ships them: an edit whose text is gone is
 * reported to do by hand, and everything else is still applied. The root README.md is yours: it is left alone.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { filterSections, readDependencies } from './workspace-yaml.mjs'

const root = path.resolve(import.meta.dirname, '..')

function git(...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
}

if (git('status', '--porcelain') || !git('ls-files', 'package.json')) {
  console.error('[remove-chat] commit or stash everything first, so that this can be undone')
  process.exit(1)
}

const paths = [
  'apps/backend-convex/chat',
  'apps/backend-convex/convex/files.ts',
  'apps/backend-convex/convex/messages.ts',
  'apps/backend-convex/convex/threads.ts',
  'apps/frontend/e2e/chat.spec.ts',
  'docs/CHAT.md',
  'locals/common/src/chat.test.ts',
  'locals/common/src/chat.ts',
  'locals/common/src/chatStream.test.ts',
  'locals/common/src/chatStream.ts',
  'locals/locales/src/sheets/chat',
  'locals/nuxt-layer-chat',
  'scripts/remove-chat.mjs',
  'scripts/workspace-yaml.mjs',
]

const chatDependencies = [
  '@ai-sdk/anthropic',
  '@ai-sdk/google',
  '@ai-sdk/groq',
  '@ai-sdk/openai',
  '@ai-sdk/openai-compatible',
  '@ai-sdk/provider',
  '@convex-dev/sharded-counter',
  '@hono/zod-validator',
  '@openrouter/ai-sdk-provider',
  'ai',
  'ai-fallback',
  'kontroll',
  'zod',
]

/** Your own code in the Convex app, which may use some of the same packages by now. */
const ownCode = git('ls-files', '--', 'apps/backend-convex/*.ts', ':!apps/backend-convex/convex/_generated', ':!apps/backend-convex/convex/convex.config.ts')
  .split('\n')
  .filter(file => !paths.some(entry => file === entry || file.startsWith(`${entry}/`)))
  .map(file => fs.readFileSync(path.join(root, file), 'utf8'))
  .join('\n')
const isUsed = name => ownCode.includes(`'${name}'`) || ownCode.includes(`'${name}/`)
const keepCounter = isUsed('@convex-dev/sharded-counter')

/** Drops the lines that are exactly these, so that nothing sharing a line with them gets lost. */
function dropLines(...texts) {
  return texts.map(text => [
    text,
    line => line.trim() !== text,
  ])
}

/** Drops the lines containing these. */
function dropMentions(...texts) {
  return texts.map(text => [
    text,
    line => !line.includes(text),
  ])
}

/** `[file, [text or pattern to find, replacement or filter for the lines to keep]...]` */
const edits = [
  [
    'apps/frontend/nuxt.config.ts',
    [`'@local/nuxt-layer-chat', `, ''],
  ],
  [
    'apps/frontend/package.json',
    ...dropLines('"@local/nuxt-layer-chat": "workspace:*",'),
  ],

  [
    'apps/backend-convex/convex/schema.ts',
    ...dropLines(`import { chatTables } from '../chat/schema'`, '...chatTables,'),
  ],
  [
    'apps/backend-convex/convex/crons.ts',
    ...dropLines(`import { registerChatCrons } from '../chat/crons'`, 'registerChatCrons(crons)'),
  ],
  [
    'apps/backend-convex/convex/http.ts',
    ...dropLines(`import { registerChatRoutes } from '../chat/http'`, 'registerChatRoutes(app)'),
  ],
  [
    'apps/backend-convex/convex/convex.config.ts',
    ...keepCounter
      ? []
      : dropLines(`import shardedCounter from '@convex-dev/sharded-counter/convex.config'`, 'app.use(shardedCounter)'),
  ],
  // Needs a dev deployment to regenerate, so it is edited to what Convex would generate.
  [
    'apps/backend-convex/convex/_generated/api.d.ts',
    ...dropLines(
      'import type * as files from "../files.js";',
      'import type * as messages from "../messages.js";',
      'import type * as threads from "../threads.js";',
      'files: typeof files;',
      'messages: typeof messages;',
      'threads: typeof threads;',
    ),
    ...keepCounter
      ? []
      : dropMentions('shardedCounter: import('),
  ],
  [
    'apps/backend-convex/tsconfig.json',
    ...dropLines('"./chat/**/*",'),
  ],
  [
    'eslint.config.js',
    ['`chat/**` and `utils/**` run', '`utils/**` runs'],
    ['{convex,chat,utils}', '{convex,utils}'],
  ],

  [
    'locals/locales/entry.ts',
    ['frontend|backend|chat/', 'frontend|backend/'],
    ['the shared (global) and chat buckets', 'the shared (global) bucket'],
    [`, 'chat/i18n.csv'`, ''],
  ],
  [
    'locals/locales/README.md',
    ...dropMentions('`chat/i18n.csv`'),
  ],
  [
    'i18n.json',
    ...dropLines('"locals/locales/src/sheets/chat/i18n.csv",'),
  ],
  [
    'i18n.lock',
    [/^ {2}bd22b587bf4cf4eae181319b2d5ecf0a:\n(?: {4}.*\n)*/m, ''],
  ],

  [
    'sst.config.ts',
    ...dropMentions('// Only the browser can render a chat', '"/chat/"'),
  ],
  [
    '.github/workflows/docker.yml',
    ...dropMentions('/chat/'),
  ],

  [
    'apps/frontend/README.md',
    [/^It also extends \[`@local\/nuxt-layer-chat`\].*\n\n/m, ''],
  ],
  [
    'AGENTS.md',
    [', [`docs/CHAT.md`](./docs/CHAT.md)', ''],
    ...dropMentions('- [`docs/CHAT.md`]'),
    [' touching chat', ' touching Convex'],
    [/, `nuxt-layer-chat` \([^)]*\)/, ''],
    [', `remove-chat.mjs` removes AI chat', ''],
    [', and `frontend` also `@local/nuxt-layer-chat`', ''],
  ],
  [
    'docs/ARCHITECTURE.md',
    [' everything for AI chat is in its `chat/`;', ''],
    ...dropMentions('`chat/crons.ts` wipes', 'Attachment bytes live', '- `locals/nuxt-layer-chat`'),
    ['`src/chat.ts`, `src/chatStream.ts`, ', ''],
    [', as chat does', ''],
    ['`dist/chat/*`, ', ''],
    ['the global and chat buckets are', 'the global bucket is'],
  ],
  [
    'docs/WORKFLOWS.md',
    ['`@local/nuxt-layer-chat`, ', ''],
    [/; `@local\/nuxt-layer-chat` therefore keeps .*(?=\.\n)/, ''],
    ...dropMentions('- **AI chat**'),
  ],
  [
    'apps/backend-convex/README.md',
    ...dropMentions('`OPENROUTER_API_KEY`'),
    [/^Users bring the keys.*\n\n/m, ''],
    [/^Prompt caching needs no variable.*\n(?:.+\n)*\n/m, ''],
    [/^The hosted free chain in.*\n(?:.+\n)*\n/m, ''],
  ],
]

const missed = []

/** Checked out by Git for Windows, files usually have CRLF line endings. */
function edit(file, change) {
  const target = path.join(root, file)
  if (!fs.existsSync(target))
    return missed.push(file)
  const raw = fs.readFileSync(target, 'utf8')
  const text = change(raw.replaceAll('\r\n', '\n'))
  fs.writeFileSync(target, raw.includes('\r\n')
    ? text.replaceAll('\n', '\r\n')
    : text)
}

for (const [file, ...changes] of edits) {
  edit(file, text => changes.reduce((current, [find, replacement]) => {
    const next = typeof replacement === 'function'
      ? current.split('\n').filter(replacement).join('\n')
      : current.replace(find, () => replacement)
    if (next === current)
      missed.push(`${file}: ${find}`)
    return next
  }, text))
}

for (const entry of paths)
  fs.rmSync(path.join(root, entry), { recursive: true, force: true })

edit('apps/backend-convex/package.json', (text) => {
  const manifest = JSON.parse(text)
  for (const name of chatDependencies) {
    if (isUsed(name))
      continue
    delete manifest.dependencies?.[name]
    delete manifest.devDependencies?.[name]
  }
  return `${JSON.stringify(manifest, null, 2)}\n`
})

const dependencies = readDependencies(root)
filterSections(root, {
  catalog: name => dependencies.has(name),
  overrides: name => !name.startsWith('@ai-sdk/') || dependencies.has(name),
})

if (fs.existsSync(path.join(root, 'renovate.json'))) {
  edit('renovate.json', (text) => {
    const config = JSON.parse(text)
    config.packageRules = config.packageRules?.filter(rule => rule.groupName !== 'AI SDK')
    if (!config.packageRules?.length)
      delete config.packageRules
    return `${JSON.stringify(config, null, 2)}\n`
  })
}

if (missed.length) {
  console.error(`[remove-chat] chat is removed, except for these, which look different here. Remove them by hand:\n${missed.map(entry => `  - ${entry}`).join('\n')}`)
  process.exit(1)
}
console.log('[remove-chat] done. Run `pnpm install`, then `pnpm run check`.')
