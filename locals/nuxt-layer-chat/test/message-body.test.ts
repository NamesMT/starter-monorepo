import { parseMarkdown } from '@nuxtjs/mdc/runtime'
import { describe, expect, it } from 'vitest'
import { resolveEmbed, safeMessageBody } from '../app/utils/chat/message-body'

const page = 'https://app.test/chat/1'

async function parse(markdown: string) {
  return (await parseMarkdown(markdown, { toc: false, contentHeading: false })).body
}

async function render(markdown: string) {
  return JSON.stringify(safeMessageBody(await parse(markdown), page))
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
    const body = safeMessageBody(await parse(markdown), page)
    const elements = (node: any): any[] => [
      node,
      ...(node.children ?? []).flatMap(elements),
    ].filter(n => n.type === 'element')

    expect(elements(body).filter(n => !['p', 'svg', 'span'].includes(n.tag))).toEqual([])
    expect(JSON.stringify(elements(body).map(n => n.props))).not.toContain('PWN')
  })

  it('removes a fake login form but keeps its text', async () => {
    const tree = await render('<form action="https://PWN"><label>Password</label><input type="password" name="p"><button>Log in</button></form>\n\n<dialog open>hey</dialog>')

    expect(tree).not.toMatch(/"tag":"(?:form|label|input|button|dialog)"|PWN/)
    expect(tree).toContain('Password')
    expect(tree).toContain('Log in')
  })

  it.each([
    ['style', '<div style="position:fixed;inset:0">x</div>'],
    ['upper case style', '::div{STYLE="position:fixed"}\nx\n::'],
    ['bound style', '::div{:style="{\\"position\\":\\"fixed\\"}"}\nx\n::'],
    ['classes', '[x](https://a.test){.fixed .inset-0}'],
    ['bound classes', '::div{:class="\\"fixed\\""}\nx\n::'],
    ['classes on code', '```ts {class="fixed"}\nx\n```\n\n`x`{.fixed}'],
    ['popover', '<div popover="fixed">x</div>'],
    ['overflowing svg', '<svg overflow="fixed"><rect width="9999"/></svg>'],
    ['oversized formula', '<math><mpadded width="fixed" voffset="fixed"><mtext mathsize="fixed">x</mtext></mpadded></math>'],
    ['stylesheet', '<style>.shiki span { position: fixed }</style>'],
    ['stylesheet with an import', '<style>@import "//a.test/fixed"; .shiki span {}</style>'],
    ['linked stylesheet', '<link rel="stylesheet" href="https://a.test/fixed.css">'],
  ])('ignores styling: %s', async (_name, markdown) => {
    const body = safeMessageBody(await parse(markdown), page)
    const active = (node: any): any[] => [
      node.props,
      node.tag === 'style'
        ? node.children
        : [],
      ...(node.children ?? []).map(active),
    ]

    expect(JSON.stringify(active(body)).replaceAll('meta', '')).not.toMatch(/"[^"]*fixed/)
  })

  it('keeps the colours of highlighted code', () => {
    const css = 'html .default .shiki span {color: var(--shiki-default);background: var(--shiki-default-bg);}html.dark .shiki span {color: var(--shiki-dark);}'
    const body = {
      type: 'root',
      children: [
        {
          type: 'element',
          tag: 'pre',
          props: {
            className: ['language-ts', 'shiki', 'shiki-themes'],
            style: '--shiki-default:#24292e;--shiki-dark-bg:#24292e',
          },
          children: [
            {
              type: 'element',
              tag: 'span',
              props: {
                class: ['line'],
                line: 1,
                style: '--shiki-default:#D73A49;--shiki-dark:#F97583',
              },
              children: [],
            },
          ],
        },
        {
          type: 'element',
          tag: 'style',
          props: {},
          children: [
            { type: 'text', value: css },
          ],
        },
      ],
    } as any

    expect(safeMessageBody(body, page)).toEqual(body)
  })

  it('keeps the content of an unknown element', async () => {
    expect(await render('<think>why <b>not</b></think>')).toMatch(/"tag":"span","props":\{\},"children":\[\{"type":"text","value":"\s*(?:\\n)?why.*"tag":"b".*not/)
  })

  it.each([
    '# Hi\n\n- [x] a\n- b\n\n| a |\n|---|\n| 1 |\n\n~~d~~ **b** *i* [a](https://a.test) `<iframe>`[^1]\n\n[^1]: note',
    '```html\n<iframe src="x"></iframe>\n```\n\n> q\n\n---\n\n![a](/x.png) :smile:',
    '<details><summary>s</summary>x</details> <kbd>k</kbd> H<sub>2</sub>O',
    '<svg viewBox="0 0 1 1"><defs><linearGradient id="a"><stop/></linearGradient></defs><path d="M0"/></svg>',
    '<math display="block"><mfrac><mn>1</mn><mi mathvariant="normal">x</mi></mfrac></math>',
  ])('leaves a normal message as it is: %s', async (markdown) => {
    const body = await parse(markdown)

    expect(safeMessageBody(body, page)).toEqual(body)
  })
})

describe('resolveEmbed', () => {
  it('keeps another site in its own origin, without the right to navigate or submit', () => {
    const embed = resolveEmbed('https://www.youtube.com/embed/x', page)!

    expect(embed.host).toBe('www.youtube.com')
    expect(embed.sandbox).toContain('allow-same-origin')
    expect(embed.sandbox).not.toMatch(/top-navigation|allow-forms|allow-modals/)
  })

  it.each(['/chat', 'https://app.test/chat', '//app.test/chat'])('cuts our own page off from the chat: %s', (src) => {
    expect(resolveEmbed(src, page)!.sandbox).not.toContain('allow-same-origin')
  })

  it.each([
    undefined,
    1,
    'https://',
    'javascript:alert(1)',
    'data:text/html,x',
    'blob:https://app.test/x',
  ])('refuses %s', (src) => {
    expect(resolveEmbed(src, page)).toBeUndefined()
  })
})
