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

if (execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim()) {
  console.error('[remove-chat] commit or stash your changes first, so that this can be undone')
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

/** Matches whole lines containing one of the texts. */
function lines(...texts) {
  return new RegExp(`^.*(?:${texts.map(RegExp.escape).join('|')}).*\\n`, 'gm')
}

/** `[file, [text or pattern to find, replacement (default: nothing)]...]` */
const edits = [
  ['apps/frontend/nuxt.config.ts', [`'@local/nuxt-layer-chat', `]],
  ['apps/frontend/package.json', [lines('"@local/nuxt-layer-chat"')]],

  ['apps/backend-convex/convex/schema.ts', [lines('chatTables')]],
  ['apps/backend-convex/convex/crons.ts', [lines('registerChatCrons')]],
  ['apps/backend-convex/convex/http.ts', [lines('registerChatRoutes')]],
  ['apps/backend-convex/convex/convex.config.ts', [lines('shardedCounter')]],
  // Needs a dev deployment to regenerate, so it is edited to what Convex would generate.
  ['apps/backend-convex/convex/_generated/api.d.ts', [lines('typeof files;', 'typeof messages;', 'typeof threads;', 'as files ', 'as messages ', 'as threads ', 'shardedCounter')]],
  ['apps/backend-convex/tsconfig.json', [lines('"./chat/**/*"')]],
  ['apps/backend-convex/package.json', [lines(
    '"@ai-sdk/',
    '"@convex-dev/sharded-counter"',
    '"@hono/zod-validator"',
    '"@openrouter/ai-sdk-provider"',
    '"ai"',
    '"ai-fallback"',
    '"kontroll"',
    // Last in `dependencies`: takes the comma before it along.
  )], [/,\n {4}"zod": "catalog:"/]],
  ['eslint.config.js', ['`chat/**` and `utils/**` run', '`utils/**` runs'], ['{convex,chat,utils}', '{convex,utils}']],

  ['locals/locales/entry.ts', ['frontend|backend|chat/', 'frontend|backend/'], ['the shared (global) and chat buckets', 'the shared (global) bucket'], [`, 'chat/i18n.csv'`]],
  ['i18n.json', [lines('sheets/chat/i18n.csv')]],
  ['i18n.lock', [/^ {2}bd22b587bf4cf4eae181319b2d5ecf0a:\n(?: {4}.*\n)*/m]],

  ['README.md', [
    lines('(#highlight-features--components)', '(#ai--llm-chat)'),
  ], [
    /^### Highlight Features \/ Components\n[\s\S]*?(?=^### )/m,
  ], [
    ', utilized to power components like `AI Chat`',
  ], [
    ' (AI Chat)',
  ]],
  ['AGENTS.md', [', [`docs/CHAT.md`](./docs/CHAT.md)'], [lines('- [`docs/CHAT.md`]')], [' touching chat', ' touching Convex'], [/, `nuxt-layer-chat` \([^)]*\)/], [', `remove-chat.mjs` removes AI chat'], [', and `frontend` also `@local/nuxt-layer-chat`']],
  ['docs/ARCHITECTURE.md', [' everything for AI chat is in its `chat/`;'], [lines('`chat/crons.ts` wipes', 'Attachment bytes live', '- `locals/nuxt-layer-chat`')], ['`src/chat.ts`, '], [', as chat does'], ['`dist/chat/*`, '], ['the global and chat buckets are', 'the global bucket is']],
  ['docs/WORKFLOWS.md', ['`@local/nuxt-layer-chat`, '], [/; `@local\/nuxt-layer-chat` therefore keeps .*(?=\.\n)/]],
  ['apps/backend-convex/README.md', [lines('`OPENROUTER_API_KEY`', '`OPENAI_API_KEY`')], [/^Prompt caching needs[\s\S]*?#the-hosted-free-tier\)\.\n\n/m]],
]

const missed = []
for (const [file, ...changes] of edits) {
  const target = path.join(root, file)
  let text = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : ''
  for (const [find, replacement = ''] of changes) {
    const next = text.replace(find, () => replacement)
    if (next === text)
      missed.push(`${file}: ${find}`)
    text = next
  }
  if (fs.existsSync(target))
    fs.writeFileSync(target, text)
}

for (const entry of paths)
  fs.rmSync(path.join(root, entry), { recursive: true, force: true })

if (missed.length) {
  console.error(`[remove-chat] not found, remove these by hand:\n${missed.map(entry => `  - ${entry}`).join('\n')}`)
  process.exit(1)
}
console.log('[remove-chat] done. Run `pnpm install`, then `pnpm run check`.')
