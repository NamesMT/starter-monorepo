import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref, watch } from 'vue'

const stored = new Map<string, string>()
let nuxtApp: { isHydrating: boolean, payload: { serverRendered: boolean }, hooks: { hookOnce: (name: string, run: () => void) => void } }

beforeEach(() => {
  const states = new Map<string, unknown>()
  stored.clear()
  nuxtApp = {
    isHydrating: false,
    payload: { serverRendered: true },
    hooks: {
      hookOnce: () => {},
    },
  }
  vi.stubGlobal('useNuxtApp', () => nuxtApp)
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  })
  vi.stubGlobal('effectScope', effectScope)
  vi.stubGlobal('watch', watch)
  vi.stubGlobal('useState', (key: string, defaultValue?: () => unknown) => {
    if (!states.has(key))
      states.set(key, ref(defaultValue?.()))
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

it('keeps the default value until a prerendered page is hydrated', async () => {
  const { useLocalState } = await import('../app/composables/state')
  stored.set('language', '"stored"')
  let hydrated = () => {}
  nuxtApp.isHydrating = true
  nuxtApp.hooks.hookOnce = (_name, run) => { hydrated = run }

  const state = useLocalState('language', () => 'built')
  expect(state.value).toBe('built')

  hydrated()
  expect(state.value).toBe('stored')
})
