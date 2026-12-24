import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, watch } from 'vue'

const stored = new Map<string, string>()

beforeEach(() => {
  const states = new Map<string, unknown>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  })
  vi.stubGlobal('effectScope', effectScope)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useState', (key: string) => {
    if (!states.has(key))
      states.set(key, ref())
    return states.get(key)
  })
})
afterEach(() => vi.unstubAllGlobals())

it('keeps saving after the component that used it first is gone', async () => {
  const { useLocalState } = await import('../app/composables/state')

  for (const value of ['one', 'two']) {
    const component = effectScope()
    component.run(() => useLocalState<string>('name'))!.value = value
    await nextTick()
    component.stop()

    expect(stored.get('name')).toBe(JSON.stringify(value))
  }
})
