import { cpSync, existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

/**
 * The last step of `pnpm run build:server`, run from the repository's root. Copies what was built to
 * `.server/<time>`, so that a running server keeps complete files while the next version is built.
 * Only then `.server/current.mjs`, which starts a version, changes to the new one.
 */
const current = '.server/current.mjs'
const version = String(Date.now())
const previous = existsSync(current)
  ? readFileSync(current, 'utf8').match(/'(\d+)'/)[1]
  : version

for (const dir of ['apps/backend/dist/server', 'apps/frontend/.output/public'])
  cpSync(dir, `.server/${version}/${dir}`, { recursive: true })

writeFileSync(`${current}.tmp`, `import { readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

// To go back to the version before, swap both and restart.
const [version, previous] = ['${version}', '${previous}']
await import(\`./\${version}/apps/backend/dist/server/node.mjs\`)

// Only once this one listens: a server that was not restarted may still use an older version.
for (const name of await readdir(import.meta.dirname)) {
  if (name < version && name < previous)
    await rm(join(import.meta.dirname, name), { recursive: true }).catch(() => {})
}
`)
renameSync(`${current}.tmp`, current)
