// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { useImeGuard } from '../app/composables/useImeGuard'

const scope = effectScope()
let now = 1000

/** An event at the current time. */
function at<T extends Event>(event: T) {
  Object.defineProperty(event, 'timeStamp', { value: now })
  return event
}
const enter = (init: KeyboardEventInit = {}) => at(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, ...init }))

afterEach(() => scope.stop())

it('knows the keys of an input method, also just after it ended', () => {
  const isImeKey = scope.run(useImeGuard)!
  expect(isImeKey(enter())).toBe(false)
  expect(isImeKey(enter({ isComposing: true }))).toBe(true)
  expect(isImeKey(enter({ keyCode: 229 }))).toBe(true)

  document.dispatchEvent(at(new Event('compositionend', { bubbles: true })))
  now += 20
  expect(isImeKey(enter())).toBe(true)
  now += 100
  expect(isImeKey(enter())).toBe(false)
})
