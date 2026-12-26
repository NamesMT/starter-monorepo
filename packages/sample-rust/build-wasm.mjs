#!/usr/bin/env node
/**
 * Compiles this crate to WebAssembly and writes it to `dist`, with JavaScript and types around it, so that
 * other packages can import it. They get the functions that have `wasm_bindgen` in `src`.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const run = (command, ...args) => execFileSync(command, args, { stdio: 'inherit' })

const metadata = JSON.parse(execFileSync('cargo', [
  'metadata',
  '--locked',
  '--all-features',
  '--format-version=1',
], { encoding: 'utf8', maxBuffer: 2 ** 28 }))
const crate = metadata.packages.find(({ id }) => id === metadata.resolve.root)
const { version } = metadata.packages.find(({ name }) => name === 'wasm-bindgen')

run('cargo', 'rustc', '--lib', '--crate-type=cdylib', '--features=wasm', '--target=wasm32-unknown-unknown', '--release', '--locked')

// The tool must have the same version as the library. Cargo keeps it in `target`, and builds it only once.
const tools = path.join(metadata.target_directory, `wasm-bindgen-${version}`)
const extension = process.platform === 'win32'
  ? '.exe'
  : ''
const tool = path.join(tools, 'bin', `wasm-bindgen${extension}`)
if (!fs.existsSync(tool)) {
  console.warn(`[build-wasm] building wasm-bindgen ${version}, which takes a minute and happens once`)
  run('cargo', 'install', 'wasm-bindgen-cli', `--version=${version}`, '--locked', '--debug', '--quiet', `--root=${tools}`)
}

fs.rmSync('dist', { recursive: true, force: true })
// For Node. Browsers need `web`, see https://wasm-bindgen.github.io/wasm-bindgen/reference/deployment.html
run(tool, '--target=experimental-nodejs-module', '--out-dir=dist', '--out-name=index', path.join(
  metadata.target_directory,
  'wasm32-unknown-unknown/release',
  `${crate.name.replaceAll('-', '_')}.wasm`,
))
