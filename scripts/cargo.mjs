#!/usr/bin/env node
/**
 * Runs cargo for the scripts of Rust packages. Without Rust it does nothing, so that `pnpm run check`
 * also works for people who only touch the rest. GitHub's runners have it, and there it is required.
 */
import { spawnSync } from 'node:child_process'
import process from 'node:process'

const { error, status } = spawnSync('cargo', process.argv.slice(2), { stdio: 'inherit' })
if (error?.code === 'ENOENT' && !process.env.GITHUB_ACTIONS) {
  console.warn('[cargo] skipped, because Rust is not installed: see https://rustup.rs')
}
else {
  if (error)
    console.error(`[cargo] ${error.message}`)
  process.exitCode = status ?? 1
}
