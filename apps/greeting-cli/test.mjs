import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { test } from 'node:test'

function run(...args) {
  return spawnSync(process.execPath, ['dist/cli.mjs', ...args], { encoding: 'utf8' })
}

test('the CLI shares library behavior and respects the end of options', () => {
  for (const name of ['Ada Lovelace', '-h']) {
    const result = run('--', name)
    assert.equal(result.status, 0)
    assert.equal(result.stdout.trim(), `Hello, ${name}!`)
    assert.equal(result.stderr, '')
  }
})

test('help succeeds and invalid arguments fail on stderr', () => {
  const help = run('-h')
  assert.equal(help.status, 0)
  assert.match(help.stdout, /^Usage:/)
  for (const args of [
    ['--unknown'],
    ['a', 'b'],
  ]) {
    const result = run(...args)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.match(result.stderr, /Usage:/)
  }
})
