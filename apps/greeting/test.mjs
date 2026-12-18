import assert from 'node:assert/strict'
import { test } from 'node:test'
import { greet } from '@namesmt/starter-greeting'

test('the package export works without invoking the CLI', () => {
  assert.equal(greet(), 'Hello, world!')
  assert.equal(greet('  '), greet())
  assert.equal(greet('  Hà  '), 'Hello, Hà!')
})
