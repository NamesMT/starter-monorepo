import { expect, expectTypeOf, it } from 'vitest'
import { greet } from './index'

it('greets the trimmed name, or the world', () => {
  expect(greet('  Hà  ')).toBe('Hello, Hà!')
  expect(greet('  ')).toBe('Hello, world!')
  expect(greet()).toBe('Hello, world!')
})

// Checked by `test:types`
it('takes an optional name and returns a string', () => {
  expectTypeOf(greet).parameters.toEqualTypeOf<[name?: string]>()
  expectTypeOf(greet).returns.toBeString()
})
