#!/usr/bin/env node
/**
 * Removes AI chat from the project and keeps Convex, with its task list demo.
 *
 * Works at any time, but expects the files as the template ships them: an edit whose text is gone is
 * reported to do by hand, and everything else is still applied.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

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

/** Drops the line containing each text. */
function dropLines(...texts) {
  return texts.map(text => [text, undefined])
}

/** `[file, [text or pattern to find, replacement]...]` */
const edits = [
  ['apps/frontend/nuxt.config.ts', [`'@local/nuxt-layer-chat', `, '']],
  ['apps/frontend/package.json', ...dropLines('"@local/nuxt-layer-chat"')],

  ['apps/backend-convex/convex/schema.ts', ...dropLines('import { chatTables }', '...chatTables')],
  ['apps/backend-convex/convex/crons.ts', ...dropLines('import { registerChatCrons }', 'registerChatCrons(')],
  ['apps/backend-convex/convex/http.ts', ...dropLines('import { registerChatRoutes }', 'registerChatRoutes(')],
  ['apps/backend-convex/convex/convex.config.ts', ...dropLines('import shardedCounter', 'app.use(shardedCounter)')],
  // Needs a dev deployment to regenerate, so it is edited to what Convex would generate.
  ['apps/backend-convex/convex/_generated/api.d.ts', ...dropLines(
    'import type * as files ',
    'import type * as messages ',
    'import type * as threads ',
    'files: typeof files;',
    'messages: typeof messages;',
    'threads: typeof threads;',
    'shardedCounter:',
  )],
  ['apps/backend-convex/tsconfig.json', ...dropLines('"./chat/**/*"')],
  ['eslint.config.js', ['`chat/**` and `utils/**` run', '`utils/**` runs'], ['{convex,chat,utils}', '{convex,utils}']],

  ['locals/locales/entry.ts', ['frontend|backend|chat/', 'frontend|backend/'], ['the shared (global) and chat buckets', 'the shared (global) bucket'], [`, 'chat/i18n.csv'`, '']],
  ['i18n.json', ...dropLines('sheets/chat/i18n.csv')],
  ['i18n.lock', [/^ {2}bd22b587bf4cf4eae181319b2d5ecf0a:\n(?: {4}.*\n)*/m, '']],

  ['README.md', ...dropLines('(#highlight-features--components)', '(#ai--llm-chat)'), [
    // Only up to the end of chat's own block, and never past another heading.
    /^### Highlight Features \/ Components\n\n#### AI \/ LLM Chat\n(?:(?!#)[^\n]*\n)*?<\/details>\n\n/m,
    '',
  ], [
    ', utilized to power components like `AI Chat`',
    '',
  ], [
    ' (AI Chat)',
    '',
  ], [
    'Its crons wipe **all** threads and messages daily at 00:00 UTC for demo cost control — remove them before real use.',
    'Its cron clears the demo\'s task list every hour — remove it before real use.',
  ]],
  ['AGENTS.md', [', [`docs/CHAT.md`](./docs/CHAT.md)', ''], ...dropLines('- [`docs/CHAT.md`]'), [' touching chat', ' touching Convex'], [/, `nuxt-layer-chat` \([^)]*\)/, ''], [', `remove-chat.mjs` removes AI chat', ''], [', and `frontend` also `@local/nuxt-layer-chat`', '']],
  ['docs/ARCHITECTURE.md', [' everything for AI chat is in its `chat/`;', ''], ...dropLines('`chat/crons.ts` wipes', 'Attachment bytes live', '- `locals/nuxt-layer-chat`'), ['`src/chat.ts`, ', ''], [', as chat does', ''], ['`dist/chat/*`, ', ''], ['the global and chat buckets are', 'the global bucket is']],
  ['docs/WORKFLOWS.md', ['`@local/nuxt-layer-chat`, ', ''], [/; `@local\/nuxt-layer-chat` therefore keeps .*(?=\.\n)/, '']],
  ['apps/backend-convex/README.md', ...dropLines('`OPENROUTER_API_KEY`', '`OPENAI_API_KEY`'), [/^Prompt caching needs no variable.*\n(?:.+\n)*\n/m, ''], [/^The hosted free chain in.*\n(?:.+\n)*\n/m, '']],
]

const missed = []

/** Checked out by Git for Windows, files usually have CRLF line endings. */
function edit(file, change) {
  const target = path.join(root, file)
  if (!fs.existsSync(target))
    return missed.push(file)
  const raw = fs.readFileSync(target, 'utf8')
  const text = change(raw.replaceAll('\r\n', '\n'))
  fs.writeFileSync(target, raw.includes('\r\n') ? text.replaceAll('\n', '\r\n') : text)
}

for (const [file, ...changes] of edits) {
  edit(file, text => changes.reduce((current, [find, replacement]) => {
    const next = replacement === undefined
      ? current.split('\n').filter(line => !line.includes(find)).join('\n')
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
  const sources = git('ls-files', '--', 'apps/backend-convex/*.ts')
    .split('\n')
    .map(file => path.join(root, file))
    .filter(file => fs.existsSync(file))
    .map(file => fs.readFileSync(file, 'utf8'))
    .join('\n')
  for (const name of chatDependencies) {
    // Your own code may use one of them by now.
    if (sources.includes(`'${name}'`) || sources.includes(`'${name}/`))
      continue
    delete manifest.dependencies?.[name]
    delete manifest.devDependencies?.[name]
  }
  return `${JSON.stringify(manifest, null, 2)}\n`
})

if (missed.length) {
  console.error(`[remove-chat] chat is removed, except for these, which look different here. Remove them by hand:\n${missed.map(entry => `  - ${entry}`).join('\n')}`)
  process.exit(1)
}
console.log('[remove-chat] done. Run `pnpm install`, then `pnpm run check`.')
