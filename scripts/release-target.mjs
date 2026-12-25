#!/usr/bin/env node
/**
 * Resolves the workspace package a release was dispatched for, and checks the requested version
 * against the one on disk and existing release tags.
 *
 * Human-readable messages go to stderr and `key=value` output goes to stdout, so a workflow can
 * append this straight to $GITHUB_OUTPUT while the log stays readable.
 */
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import semver from 'semver'

const root = process.cwd()
const pkgName = process.argv[2] ?? ''
const requested = process.argv[3] ?? ''

if (pkgName.length === 0) {
  console.error('usage: release-target.mjs <package> [version]')
  process.exit(1)
}

const packages = JSON.parse(
  execFileSync('pnpm', [
    '-r',
    'list',
    '--depth',
    '-1',
    '--json',
  ], { cwd: root, encoding: 'utf8' }),
)
const target = packages.find(entry => entry.name === pkgName)

if (!target) {
  console.error(`[release] no workspace package named "${pkgName}" — for npm:`)
  for (const entry of packages.filter(entry => !entry.private))
    console.error(`  - ${entry.name}`)
  process.exit(1)
}

const current = target.version ?? '0.0.0'

if (process.argv[4] === '--publish-only') {
  if (target.private || !requested || semver.valid(requested) !== requested || requested !== current) {
    console.error('[release] --publish-only requires the current version of a public package')
    process.exit(1)
  }

  const tag = `refs/tags/${pkgName}@${requested}`
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  if (!git('tag', '--list', `${pkgName}@${requested}`).trim()) {
    console.error(`[release] missing release tag ${tag}`)
    process.exit(1)
  }
  git('merge-base', '--is-ancestor', tag, 'HEAD')
  // Shared dependencies may affect the tarball even if the selected package is unchanged.
  if (git('diff', '--name-only', tag, 'HEAD', '--', '.', ':(exclude).github/workflows/release.yml')) {
    console.error(`[release] source differs from ${tag}`)
    process.exit(1)
  }
}
else if (requested.length > 0) {
  if (semver.valid(requested) !== requested) {
    console.error(`[release] "${requested}" is not a version — expected 1.2.3 or 1.2.3-rc.1`)
    process.exit(1)
  }
  if (!semver.gt(requested, current)) {
    console.error(`[release] "${requested}" is not greater than ${pkgName}'s current ${current}`)
    process.exit(1)
  }
  const tag = `${pkgName}@${requested}`
  if (execFileSync('git', ['tag', '--list', tag], { cwd: root, encoding: 'utf8' }).trim() === tag) {
    console.error(`[release] tag "${tag}" already exists`)
    process.exit(1)
  }
}

console.error(`[release] ${pkgName}: ${current} -> ${requested || '(bumped from the commits)'}`)

// npm refuses to publish a package whose package.json sets `"private": true`, so a private package
// still gets the changelog, tag and GitHub release, but no publish.
const isPrivate = target.private === true
if (isPrivate)
  console.error(`[release] ${pkgName} is "private" — publish will be skipped`)

console.log(`path=${path.relative(root, target.path) || '.'}`)
console.log(`publish=${isPrivate ? 'false' : 'true'}`)
