import { useConvexClient, useConvexMutation, useConvexQuery } from 'convex-vue'
import { getFunctionName } from 'convex/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, ref } from 'vue'
import { Button } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button'
import { Input } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/input'

/** How Convex answers the query for the tasks. */
let answer: { result: (value: unknown) => void, error: (error: Error) => void }
/** How it answers the one that was added. */
let added: { resolve: () => void, reject: (error: Error) => void }
const mutation = vi.fn(() => new Promise<void>((resolve, reject) => { added = { resolve, reject } }))

let root: HTMLElement

beforeEach(async () => {
  mutation.mockClear()
  vi.stubGlobal('ref', ref)
  vi.stubGlobal('useConvexClient', useConvexClient)
  vi.stubGlobal('useConvexMutation', useConvexMutation)
  vi.stubGlobal('useConvexQuery', useConvexQuery)
  vi.stubGlobal('getConvexErrorMessage', (error: Error) => error.message)
  vi.stubGlobal('useNuxtApp', () => ({}))
  vi.stubGlobal('useI18n', () => ({
    ts: (key: string) => key,
  }))

  const client = {
    client: {
      url: 'https://example.convex.cloud',
      localQueryResult: () => undefined,
    },
    mutation,
    onUpdate: (query: any, _: unknown, result: typeof answer.result, error: typeof answer.error) => {
      if (getFunctionName(query) === 'tasks:get')
        answer = { result, error }
    },
  }
  const text = (key: string) => key.split('.').at(-1)!
  const app = createApp((await import('../app/components/ConvexIntegrationTest.vue')).default)
  Object.assign(app.config.globalProperties, { $t: text, $ts: text })
  app.component('Button', Button).component('Input', Input)
  app.provide('convex-vue', {
    options: {},
    clientRef: ref(client),
  })
  root = document.body.appendChild(document.createElement('div'))
  app.mount(root)
})
afterEach(() => {
  root.remove()
  vi.unstubAllGlobals()
})

it('tells loading, failed and empty apart', async () => {
  const states = () => ['loading', 'failed', 'empty'].filter(state => root.textContent!.includes(state))
  expect(states()).toEqual(['loading'])

  answer.error(new Error('no'))
  await nextTick()
  expect(states()).toEqual(['failed'])

  answer.result([])
  await nextTick()
  expect(states()).toEqual(['empty'])

  answer.result([
    { _id: '1', text: 'Water the plants' },
  ])
  await nextTick()
  expect(states()).toEqual([])
  expect(root.querySelector('li')!.textContent).toContain('Water the plants')
})

async function submit(text: string) {
  const input = root.querySelector('input')!
  input.value = text
  input.dispatchEvent(new Event('input'))
  await nextTick()
  root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }))
  await nextTick()
  return {
    input,
    button: root.querySelector<HTMLButtonElement>('form button')!,
  }
}
const settle = () => new Promise(resolve => setTimeout(resolve))

it('keeps the text when adding fails, and clears it once added', async () => {
  const { input, button } = await submit('Water the plants')
  expect(mutation).toHaveBeenCalledWith(expect.anything(), { text: 'Water the plants' }, expect.anything())
  expect(button.disabled).toBe(true)

  added.reject(new Error('too many'))
  await settle()
  expect(input.value).toBe('Water the plants')
  expect(button.disabled).toBe(false)

  await submit('Water the plants')
  added.resolve()
  await settle()
  expect(input.value).toBe('')
})

it('keeps what was typed while the last one was being added', async () => {
  const { input } = await submit('Water the plants')
  input.value = 'Next'
  input.dispatchEvent(new Event('input'))

  added.resolve()
  await settle()
  expect(input.value).toBe('Next')
})
