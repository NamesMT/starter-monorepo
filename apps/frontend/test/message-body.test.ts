import { parseMarkdown } from '@nuxtjs/mdc/runtime'
import { describe, expect, it } from 'vitest'
import { resolveEmbed, safeMessageBody } from '../app/utils/chat/message-body'

async function parse(markdown: string) {
  return (await parseMarkdown(markdown, { toc: false, contentHeading: false })).body
}

async function render(markdown: string) {
  return JSON.stringify(safeMessageBody(await parse(markdown)))
}

describe('safeMessageBody', () => {
  it.each([
    ['html', '<iframe src="https://a.test"></iframe>'],
    ['upper case html', '<IFRAME SRC="https://a.test"></IFRAME>'],
    ['block component', '::iframe{src="https://a.test"}\n::'],
    ['inline component', 'see :iframe{src="https://a.test"}'],
    ['inside a list', '- a\n  - <iframe src="https://a.test"></iframe>'],
    ['embed', '<embed src="https://a.test">'],
  ])('collapses a page loaded by: %s', async (_name, markdown) => {
    const tree = await render(markdown)

    expect(tree).toContain('"tag":"chat-embed","props":{"src":"https://a.test"}')
    expect(tree).not.toMatch(/"tag":"(?:iframe|embed)"/)
  })

  it.each([
    ['script in svg', '<svg>\n<x:script>PWN</x:script>\n</svg>'],
    ['script loaded in svg', '<svg>\n<x:script href="https://PWN"></x:script>\n</svg>'],
    ['nested renderer', '::m-d-c-renderer{:body=\'{"PWN":1}\'}\n::'],
    ['any global component', '::client-only{PWN="1"}\n::'],
    ['iframe under another name', '::i-frame{src="https://PWN"}\n::'],
    ['object under another name', '::o-bject{data="https://PWN"}\n::'],
    ['redirect', '<meta http-equiv="refresh" content="0;url=https://PWN">'],
    ['redirect under another name', 'x :me-ta{http-equiv="refresh" content="PWN"}'],
    ['script', '<script src="https://PWN"></script>'],
    ['base', '<base href="https://PWN">'],
  ])('leaves no element or attribute of: %s', async (_name, markdown) => {
    const body = safeMessageBody(await parse(markdown))
    const elements = (node: any): any[] => [node, ...(node.children ?? []).flatMap(elements)].filter(n => n.type === 'element')

    expect(elements(body).filter(n => !['p', 'svg', 'span'].includes(n.tag))).toEqual([])
    expect(JSON.stringify(elements(body).map(n => n.props))).not.toContain('PWN')
  })

  it('keeps the content of an unknown element', async () => {
    expect(await render('<think>why <b>not</b></think>')).toMatch(/"tag":"span","props":\{\},"children":\[\{"type":"text","value":"\s*(?:\\n)?why.*"tag":"b".*not/)
  })

  it.each([
    '# Hi\n\n- [x] a\n- b\n\n| a |\n|---|\n| 1 |\n\n~~d~~ **b** *i* [a](https://a.test) `<iframe>`[^1]\n\n[^1]: note',
    '```html\n<iframe src="x"></iframe>\n```\n\n> q\n\n---\n\n![a](https://a.test/x.png) :smile:',
    '<details><summary>s</summary>x</details> <kbd>k</kbd> H<sub>2</sub>O',
    '<svg viewBox="0 0 1 1"><defs><linearGradient id="a"><stop/></linearGradient></defs><path d="M0"/></svg>',
    '<math><mfrac><mn>1</mn><mi>x</mi></mfrac></math>',
  ])('leaves a normal message as it is: %s', async (markdown) => {
    const body = await parse(markdown)

    expect(safeMessageBody(body)).toEqual(body)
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
