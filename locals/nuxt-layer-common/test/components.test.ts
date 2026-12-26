// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { computed, h } from 'vue'
import { Button } from '../app/lib/shadcn/components/ui/button'
import { Dialog, DialogContent, DialogScrollContent } from '../app/lib/shadcn/components/ui/dialog'
import { mount } from './mount'

afterEach(() => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('a loading button is busy and can not be clicked again', async () => {
  const onClick = vi.fn()
  // `disabled` as a page passes it: it must not switch the button on again.
  const button = (await mount(Button, { loading: true, disabled: false, onClick })).querySelector('button')!

  button.click()
  expect(onClick).not.toHaveBeenCalled()
  expect(button.getAttribute('aria-busy')).toBe('true')
  expect(button.querySelector('.spinner')).not.toBeNull()
})

it('a button that is not loading only follows `disabled`', async () => {
  const onClick = vi.fn()
  const button = (await mount(Button, { onClick })).querySelector('button')!
  button.click()
  expect(onClick).toHaveBeenCalledOnce()
  expect(button.hasAttribute('aria-busy')).toBe(false)
  expect(button.querySelector('.spinner')).toBeNull()

  expect((await mount(Button, { disabled: true })).querySelector('button')!.disabled).toBe(true)
})

it.each([
  ['DialogContent', DialogContent],
  ['DialogScrollContent', DialogScrollContent],
])('the close button of %s is translated', async (_, Content) => {
  await mount({
    render: () => h(Dialog, { open: true }, () => h(Content, { 'aria-describedby': undefined })),
  })

  expect(document.querySelector('[role=dialog] button')!.textContent).toBe('close')
})

async function showErrorPage(error: object) {
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('useI18n', () => ({
    ts: (key: string) => key,
  }))
  vi.stubGlobal('useRuntimeConfig', () => ({
    app: { baseURL: '/' },
  }))
  vi.stubGlobal('useHead', () => {})
  return mount((await import('../app/error.vue')).default, { error }, { Button })
}

it('the error page tries again at the path it was given', async () => {
  const reload = vi.spyOn(location, 'reload').mockImplementation(() => {})
  const replaceState = vi.spyOn(history, 'replaceState').mockImplementation(() => {})
  const page = await showErrorPage({
    status: 401,
    data: { textKey: 'signInFailed', retryPath: '/orders#last' },
  })
  expect(page.querySelector('h1')!.textContent!.trim()).toBe('signInFailed')

  page.querySelector('button')!.click()
  expect(replaceState.mock.lastCall![2]).toBe('/orders#last')
  expect(reload).toHaveBeenCalledOnce()
})

it.each([
  [404, 'errorPage.notFound'],
  [500, 'errorPage.failed'],
])('the error page for %s has no way to try again', async (status, text) => {
  const page = await showErrorPage({ status })

  expect(page.querySelector('h1')!.textContent!.trim()).toBe(text)
  expect(page.querySelector('button')).toBeNull()
})
