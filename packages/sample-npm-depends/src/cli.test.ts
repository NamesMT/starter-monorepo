import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { build } from 'tsdown'
import { beforeAll, expect, it } from 'vitest'

// Not `dist`: a `build` may be writing that at the same time.
const outDir = 'node_modules/.test'

beforeAll(() => build({ logLevel: 'warn', outDir, publint: false }), 60_000)

function run(...args: string[]) {
  return spawnSync(process.execPath, [`${outDir}/cli.mjs`, ...args], { encoding: 'utf8' })
}

it('greets in a frame', () => {
  expect(run('Ada')).toMatchObject({
    status: 0,
    stdout: '╭─────────────╮\n│ Hello, Ada! │\n╰─────────────╯\n',
    stderr: '',
  })
})

it('takes any name after `--`', () => {
  expect(run('--', '-h').stdout).toContain('Hello, -h!')
})

it('prints its usage for --help', () => {
  expect(run('-h')).toMatchObject({
    status: 0,
    stdout: expect.stringMatching(/^Usage:/),
  })
})

it.each(['--unknown', 'a b'])('fails on stderr for %j', (args) => {
  expect(run(...args.split(' '))).toMatchObject({
    status: 1,
    stdout: '',
    stderr: expect.stringContaining('Usage:'),
  })
})
