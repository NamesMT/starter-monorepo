#!/usr/bin/env node
/**
 * Takes the versions that nothing uses any more out of the catalog in pnpm-workspace.yaml. Run it after
 * you removed parts: `node scripts/workspace-yaml.mjs`.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** The names of all dependencies in the workspace, also in packages that are not in Git yet. */
export function readDependencies(root) {
  const files = execFileSync('git', [
    'ls-files',
    '-z',
    '--cached',
    '--others',
    '--exclude-standard',
    '--',
    'package.json',
    '*/package.json',
  ], { cwd: root, encoding: 'utf8' })
  return new Set(files.split('\0')
    .filter(file => file && fs.existsSync(path.join(root, file)))
    .flatMap((file) => {
      const manifest = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'))
      return Object.keys({
        ...manifest.dependencies,
        ...manifest.devDependencies,
        ...manifest.optionalDependencies,
        ...manifest.peerDependencies,
      })
    }))
}

/**
 * Keeps the entries of each given section that pass its filter. A dropped entry takes the comment
 * above it along, and an empty section its key.
 */
export function filterSections(root, filters) {
  const target = path.join(root, 'pnpm-workspace.yaml')
  const text = fs.readFileSync(target, 'utf8')
  const eol = text.includes('\r\n')
    ? '\r\n'
    : '\n'
  const sections = text.split(eol).join('\n').split(/^(?=\S)/m)
  const kept = sections.map((section) => {
    const [head, ...lines] = section.split('\n')
    const filter = filters[head.replace(/:$/, '')]
    if (!filter)
      return section
    const result = []
    let comments = []
    for (const line of lines) {
      const [, entry] = line.match(/^ {2}(?:- )?'?((?<=')[^']+|[^\s'#:][^:]*)/) ?? []
      if (!entry) {
        comments.push(line)
        continue
      }
      if (filter(entry))
        result.push(...comments, line)
      comments = []
    }
    return result.length
      ? [
          head,
          ...result,
          ...comments,
        ].join('\n')
      : ''
  })
  fs.writeFileSync(target, kept.join('').split('\n').join(eol))
}

/** Keeps the catalog entries of dependencies, and of overrides like `'a>b': 'catalog:'`. Returns the others. */
export function pruneCatalog(root) {
  const used = readDependencies(root)
  const [overrides = ''] = fs.readFileSync(path.join(root, 'pnpm-workspace.yaml'), 'utf8').match(/^overrides:(?:\r?\n(?: .*)?)*/m) ?? []
  for (const [, selector] of overrides.matchAll(/^ +['"]?([^'"\s]+?)['"]?: *['"]?catalog:/gm))
    used.add(selector.split(/(?<=[^@|])>/).at(-1).replace(/(?<=.)@.*/, ''))
  const removed = []
  filterSections(root, {
    catalog: (name) => {
      if (!used.has(name))
        removed.push(name)
      return used.has(name)
    },
  })
  return removed
}

if (import.meta.main) {
  const removed = pruneCatalog(path.resolve(import.meta.dirname, '..'))
  console.log(removed.length
    ? `[workspace-yaml] removed ${removed.join(', ')}. Now run \`pnpm install\`.`
    : '[workspace-yaml] the catalog has no unused versions')
}
