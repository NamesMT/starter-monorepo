/** Takes entries that nothing uses any more out of pnpm-workspace.yaml, when `remove-chat.mjs` or init removed parts. */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

/** The names of all dependencies in the workspace. */
export function readDependencies(root) {
  const files = execFileSync('git', [
    'ls-files',
    '-z',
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
