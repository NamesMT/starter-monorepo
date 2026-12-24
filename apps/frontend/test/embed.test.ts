import { parseMarkdown } from '@nuxtjs/mdc/runtime'
import { describe, expect, it } from 'vitest'
import { collapseEmbeds, resolveEmbed } from '../app/utils/chat/embed'

async function render(markdown: string) {
  const { body } = await parseMarkdown(markdown, { toc: false, contentHeading: false })
  return JSON.stringify(collapseEmbeds(body))
}

describe('collapseEmbeds', () => {
  it.each([
    ['html', '<iframe src="https://a.test"></iframe>'],
    ['upper case html', '<IFRAME SRC="https://a.test"></IFRAME>'],
    ['block component', '::iframe{src="https://a.test"}\n::'],
    ['inline component', 'see :iframe{src="https://a.test"}'],
    ['a name the renderer turns into iframe', '::i-frame{src="https://a.test"}\n::'],
    ['inside svg', '<svg><foreignObject><iframe src="https://a.test"></iframe></foreignObject></svg>'],
    ['inside a list', '- a\n  - <iframe src="https://a.test"></iframe>'],
    ['embed', '<embed src="https://a.test">'],
    ['a name the renderer turns into object', '::o-bject{src="https://a.test"}\n::'],
  ])('replaces a page loaded by: %s', async (_name, markdown) => {
    const tree = await render(markdown)

    expect(tree).toContain('"tag":"chat-embed","props":{"src":"https://a.test"}')
    expect(tree).not.toMatch(/"tag":"(?:i-?frame|embed|o-?bject)"/i)
  })

  it('reads the address of an object from `data`', async () => {
    expect(await render('::o-bject{data="https://a.test"}\n::')).toContain('"src":"https://a.test"')
  })

  it.each(['<meta http-equiv="refresh" content="0;url=https://a.test">', '::meta{http-equiv="refresh"}\n::', 'x :me-ta{http-equiv="refresh"}'])('drops a redirect: %s', async (markdown) => {
    const tree = await render(markdown)

    expect(tree).not.toMatch(/me-?ta/i)
    expect(tree).not.toContain('refresh')
  })

  it('leaves other content as it is', async () => {
    const { body } = await parseMarkdown('# Hi\n\n[a](https://a.test) `<iframe>`\n\n```html\n<iframe src="x"></iframe>\n```', { toc: false, contentHeading: false })

    expect(collapseEmbeds(body)).toEqual(body)
  })
})

describe('resolveEmbed', () => {
  const page = 'https://app.test/chat/1'

  it('keeps another site in its own origin, without the right to navigate or submit', () => {
    const embed = resolveEmbed('https://www.youtube.com/embed/x', page)!

    expect(embed.host).toBe('www.youtube.com')
    expect(embed.sandbox).toContain('allow-same-origin')
    expect(embed.sandbox).not.toMatch(/top-navigation|allow-forms|allow-modals/)
  })

  it.each(['/chat', 'https://app.test/chat', '//app.test/chat'])('cuts our own page off from the chat: %s', (src) => {
    expect(resolveEmbed(src, page)!.sandbox).not.toContain('allow-same-origin')
  })

  it.each([undefined, 1, 'https://', 'javascript:alert(1)', 'data:text/html,x', 'blob:https://app.test/x'])('refuses %s', (src) => {
    expect(resolveEmbed(src, page)).toBeUndefined()
  })
})
