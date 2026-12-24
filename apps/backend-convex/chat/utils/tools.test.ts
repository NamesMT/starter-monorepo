import { expect, it } from 'vitest'
import { chatTools } from './tools'

async function calculate(expression: string) {
  return (await (chatTools.calculate.execute as any)({ expression }, {})).result
}

it.each([
  ['-2^2', -4],
  ['(-2)^2', 4],
  ['2^-1', 0.5],
  ['2^3^2', 512],
  ['3*-2', -6],
  ['1 - -2^2', 5],
  ['2*3^2', 18],
])('calculates %s', async (expression, result) => {
  expect(await calculate(expression)).toBe(result)
})
