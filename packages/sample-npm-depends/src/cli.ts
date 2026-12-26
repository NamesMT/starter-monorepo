#!/usr/bin/env node
import process from 'node:process'
import { parseArgs } from 'node:util'
import { greet } from '@namesmt/starter-monorepo'
import { frame } from 'sample-rust'

const usage = 'Usage: greet [--help] [name]'

try {
  const { values, positionals } = parseArgs({
    options: {
      help: { type: 'boolean', short: 'h' },
    },
    allowPositionals: true,
  })
  if (positionals.length > 1)
    throw new Error('Expected at most one name')

  console.log(values.help
    ? usage
    : frame(greet(positionals[0])))
}
catch (error) {
  console.error(error instanceof Error
    ? error.message
    : error)
  console.error(usage)
  process.exitCode = 1
}
