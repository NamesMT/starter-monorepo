#!/usr/bin/env node
/**
 * Runs a command that needs Rust: `node scripts/with-rust.mjs <command> [arguments]`. Without Rust it
 * does nothing, so that `pnpm run check` also works for people who only touch the rest. GitHub's runners
 * have Rust, and there it is required.
 */
import { spawnSync } from 'node:child_process'
import process from 'node:process'

const [command, ...args] = process.argv.slice(2)

if (!process.env.GITHUB_ACTIONS && spawnSync('cargo', ['--version']).error?.code === 'ENOENT') {
  console.warn(`[with-rust] skipped "${command}", because Rust is not installed: see https://rustup.rs`)
}
else {
  // On Windows, only a shell finds the commands of npm packages.
  const { error, status } = process.platform === 'win32'
    ? spawnSync([command, ...args].map(arg => /\s/.test(arg)
        ? `"${arg}"`
        : arg).join(' '), { stdio: 'inherit', shell: true })
    : spawnSync(command, args, { stdio: 'inherit' })
  if (error)
    console.error(`[with-rust] ${error.message}`)
  process.exitCode = status ?? 1
}
