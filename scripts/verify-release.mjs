import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

// Keep the fixture under the repository so the copied script resolves semver.
const root = fs.mkdtempSync(path.join(import.meta.dirname, '.release-'))
try {
  fs.mkdirSync(path.join(root, 'scripts'))
  const script = 'scripts/release-target.mjs'
  fs.copyFileSync(new URL('./release-target.mjs', import.meta.url), path.join(root, script))
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'fixture', version: '1.0.0-rc.2', private: true }))
  fs.writeFileSync(path.join(root, 'pnpm-workspace.yaml'), 'packages: ["packages/*"]\n')
  fs.mkdirSync(path.join(root, 'packages/example'), { recursive: true })
  fs.writeFileSync(path.join(root, 'packages/example/package.json'), JSON.stringify({ name: '@fixture/example', version: '0.0.0' }))

  const env = { ...process.env }
  for (const name of [
    'GIT_DIR',
    'GIT_WORK_TREE',
    'GIT_INDEX_FILE',
    'GIT_COMMON_DIR',
  ])
    delete env[name]
  const git = (...args) => execFileSync('git', args, { cwd: root, env })
  git('init', '-q')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.org', 'commit', '--allow-empty', '--no-gpg-sign', '-qm', 'fixture')
  git('tag', 'fixture@2.0.0')
  git('tag', 'unrelated@1.0.0')

  const run = version => spawnSync(process.execPath, [script, 'fixture', version], { cwd: root, env, encoding: 'utf8' })
  for (const version of ['1.0.0-rc.10', '1.0.0', '2.0.0-alpha.1']) {
    const result = run(version)
    assert.equal(result.status, 0, result.stderr)
  }
  for (const version of ['0.9.9', '1.0.0-rc.1', '1.0.0-rc.2']) {
    const result = run(version)
    assert.equal(result.status, 1, version)
    assert.match(result.stderr, /is not greater than/)
  }
  for (const version of [
    '2.0.0-rc..1',
    '2.0.0-rc.01',
    '02.0.0',
    'v2.0.0',
    '2.0.0+build',
    ' 2.0.0',
  ]) {
    const result = run(version)
    assert.equal(result.status, 1, version)
    assert.match(result.stderr, /is not a version/)
  }
  const duplicate = run('2.0.0')
  assert.equal(duplicate.status, 1)
  assert.match(duplicate.stderr, /already exists/)
  assert.equal(duplicate.stdout, '')

  const publishable = spawnSync(process.execPath, [script, '@fixture/example', '0.1.0'], { cwd: root, env, encoding: 'utf8' })
  assert.equal(publishable.status, 0, publishable.stderr)
  assert.equal(publishable.stdout.trim(), 'path=packages/example\nnpm=true\ncrate=false')

  fs.mkdirSync(path.join(root, 'packages/crate'))
  fs.writeFileSync(path.join(root, 'packages/crate/package.json'), JSON.stringify({ name: 'crate', version: '0.0.0', private: true }))
  const crate = () => spawnSync(process.execPath, [script, 'crate', '0.1.0'], { cwd: root, env, encoding: 'utf8' }).stdout.trim()
  fs.writeFileSync(path.join(root, 'packages/crate/Cargo.toml'), '[package]\nname = "crate"\npublish = false\n')
  assert.equal(crate(), 'path=packages/crate\nnpm=false\ncrate=false')
  fs.writeFileSync(path.join(root, 'packages/crate/Cargo.toml'), '[package]\nname = "crate"\n')
  assert.equal(crate(), 'path=packages/crate\nnpm=false\ncrate=true')

  const unknown = spawnSync(process.execPath, [script, 'unknown'], { cwd: root, env, encoding: 'utf8' })
  assert.equal(unknown.status, 1)
  // The private `fixture` is not offered.
  assert.deepEqual(unknown.stderr.match(/(?<=^ {2}- ).+/gm).sort(), ['@fixture/example', 'crate'])

  const retry = (name, version) => spawnSync(process.execPath, [
    script,
    name,
    version,
    '--publish-only',
  ], { cwd: root, env, encoding: 'utf8' })
  assert.match(retry('fixture', '1.0.0-rc.2').stderr, /package that is published/)
  assert.match(retry('@fixture/example', '0.1.0').stderr, /current version/)
  assert.match(retry('@fixture/example', '0.0.0').stderr, /missing release tag/)
  git('tag', '@fixture/example@0.0.0')
  const ready = retry('@fixture/example', '0.0.0')
  assert.equal(ready.status, 0, ready.stderr)
  assert.equal(ready.stdout, publishable.stdout)
  fs.writeFileSync(path.join(root, 'shared.js'), 'export const changed = true')
  git('add', 'shared.js')
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.org', 'commit', '--no-gpg-sign', '-qm', 'change shared code')
  assert.match(retry('@fixture/example', '0.0.0').stderr, /source differs/)

  const automatic = run('')
  assert.equal(automatic.status, 0, automatic.stderr)
  assert.match(automatic.stdout, /^path=\.$/m)
  assert.match(automatic.stdout, /^npm=false$/m)
}
finally {
  fs.rmSync(root, { recursive: true, force: true })
}
