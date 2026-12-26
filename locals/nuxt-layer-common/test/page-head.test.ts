import { afterEach, expect, it, vi } from 'vitest'
import { createSSRApp, reactive } from 'vue'
import { usePageHead } from '../app/composables/usePageHead'

afterEach(() => { vi.unstubAllGlobals() })

/** The head of a page with this meta, on a site that has a description of its own. */
async function headOf(meta: object) {
  const { createHead, renderSSRHead, useHead, useSeoMeta } = await import('@unhead/vue/server')
    .then(async server => ({
      ...server,
      ...await import('@unhead/vue'),
    }))
  const head = createHead()
  vi.stubGlobal('useRoute', () => reactive({ meta }))
  vi.stubGlobal('useI18n', () => ({
    ts: (key: string) => `text of ${key}`,
  }))
  vi.stubGlobal('useHead', useHead)
  vi.stubGlobal('useSeoMeta', useSeoMeta)

  const app = createSSRApp({
    render: () => null,
  })
  app.use(head)
  app.runWithContext(() => {
    useSeoMeta({ description: 'site', ogDescription: 'site' }, { tagPriority: 'low' })
    usePageHead()
  })
  return (await renderSSRHead(head)).headTags
}

it('gives a page its title and description', async () => {
  const tags = await headOf({ title: 'about.title', description: 'about.description' })

  expect(tags).toContain('<title>text of about.title</title>')
  expect(tags).toContain('<meta name="description" content="text of about.description">')
  expect(tags).toContain('<meta property="og:description" content="text of about.description">')
  expect(tags).not.toContain('site')
})

it('leaves the site\'s description to a page without one', async () => {
  const tags = await headOf({ title: 'about.title' })

  expect(tags).toContain('<meta name="description" content="site">')
  expect(tags).toContain('<meta property="og:description" content="site">')
})
