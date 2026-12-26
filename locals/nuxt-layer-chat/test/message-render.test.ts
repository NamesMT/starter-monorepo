import { parseMarkdown } from '@nuxtjs/mdc/runtime'
import MDCRenderer from '@nuxtjs/mdc/runtime/components/MDCRenderer.vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as vue from 'vue'
import { FORMULA_TAG, markFormulas } from '../app/utils/chat/formulas'
import { EMBED_TAG, IMAGE_TAG, safeMessageBody, safeMessageData } from '../app/utils/chat/message-body'

const page = 'https://app.test/chat/1'

let components: Record<string, any>
let ProseA: any

enableAutoUnmount(afterEach)

beforeAll(async () => {
  // Nuxt imports these by itself.
  for (const name of [
    'computed',
    'inject',
    'nextTick',
    'provide',
    'reactive',
    'ref',
    'useId',
    'useTemplateRef',
  ] as const)
    vi.stubGlobal(name, vue[name])
  ;(window as any).happyDOM.setURL(page)

  components = {
    [EMBED_TAG]: (await import('../app/components/chat/interface/ChatMessageEmbed.vue')).default,
    [FORMULA_TAG]: (await import('../app/components/chat/interface/ChatMessageFormula.vue')).default,
    [IMAGE_TAG]: (await import('../app/components/chat/interface/ChatMessageImage.vue')).default,
    img: (await import('../app/components/mdc/prose/ProseImg.global.vue')).default,
  }
  ProseA = (await import('../app/components/mdc/prose/ProseA.global.vue')).default
})

/** Renders a message as `ChatMessageCard` does. */
async function render(markdown: string) {
  const { body, data } = await parseMarkdown(markFormulas(markdown), { toc: false, contentHeading: false })
  const wrapper = mount({
    render: () => vue.h(vue.Suspense, null, {
      default: () => vue.h(MDCRenderer as any, {
        tag: 'div',
        body: safeMessageBody(body, page),
        data: safeMessageData(data),
        components,
      }),
    }),
  }, {
    attachTo: document.body,
    global: {
      stubs: {
        Button: { template: '<button><slot /></button>' },
      },
      mocks: {
        $t: (key: string) => key,
      },
    },
  })
  await flushPromises()
  return wrapper
}

/** Every attribute that names the other site, except what a link opens on a click. */
function mentions(root: Element) {
  return [
    ...root.querySelectorAll('*'),
  ].flatMap(element => [...element.attributes]
    .filter(({ name, value }) => /evil/i.test(value) && !(/^(?:a|area)$/i.test(element.tagName) && name === 'href'))
    .map(({ name, value }) => `${element.tagName} ${name}=${value}`))
}

const svg = (content: string) => `<svg viewBox="0 0 1 1">${content}</svg>`

describe('another site is asked for nothing before a click', () => {
  it.each([
    ['markdown image', '![a](https://evil.test/x?chat=text)'],
    ['reference image', '![a]\n\n[a]: https://evil.test/x'],
    ['image in a link', '[![a](https://evil.test/x)](https://evil.test)'],
    ['raw image', '<img src="https://evil.test/x">'],
    ['image around the tag map', ':img{src="https://evil.test/x" __ignoreMap="1"}'],
    ['bound image', ':img{:src="\'https://evil.test/x\'"}'],
    ['srcset', '<img src="/a.png" srcset="https://evil.test/x 2x">'],
    ['only a srcset', '<img alt="a" srcset="https://evil.test/x 2x">'],
    ['picture', '<picture><source srcset="https://evil.test/x"><img src="https://evil.test/y"></picture>'],
    ['view report', '<img src="/a.png" attributionsrc="https://evil.test/x">'],
    ['video', '<video src="https://evil.test/x" autoplay></video>'],
    ['poster', '<video src="/a.mp4" poster="https://evil.test/x"></video>'],
    ['video source', '<video><source src="/a.mp4"><source src="https://evil.test/x"></video>'],
    ['captions', '<video src="/a.mp4"><track default src="https://evil.test/x"></video>'],
    ['audio', '<audio src="https://evil.test/x" preload="auto"></audio>'],
    ['stray source', '<source src="https://evil.test/x">'],
    ['page', '<iframe src="https://evil.test/x" srcdoc="<img src=https://evil.test/x>"></iframe>'],
    ['object', '<object data="https://evil.test/x"></object>'],
    ['image button', '<input type="image" src="https://evil.test/x">'],
    ['stylesheet link', '<link rel="stylesheet" href="https://evil.test/x">'],
    ['prefetch link', '<link rel="dns-prefetch" href="https://evil.test">'],
    ['stylesheet', '<style>@import "https://evil.test/x"; p { background: url(https://evil.test/x) }</style>'],
    ['style', '<p style="background:url(https://evil.test/x);color:url(https://evil.test/x)">x</p>'],
    ['background', '<table background="https://evil.test/x"><tr><td background="https://evil.test/x">x</td></tr></table>'],
    ['ping of a link', '<a href="/a" ping="https://evil.test/x">x</a>'],
    [
      'svg image',
      svg('<image href="https://evil.test/x" xlink:href="https://evil.test/y"/>'),
    ],
    [
      'svg use',
      svg('<use href="https://evil.test/x#a"/><use xlink:href="https://evil.test/x#a"/>'),
    ],
    [
      'svg use of inline data',
      svg(`<use href="data:image/svg+xml,<svg id='a'><image href='https://evil.test/x'/></svg>#a"/>`),
    ],
    [
      'svg pattern and gradient',
      svg('<pattern href="https://evil.test/x#a"/><linearGradient href="https://evil.test/x#a"/>'),
    ],
    [
      'svg references',
      svg('<rect fill="url(https://evil.test/x#a)" stroke="url(//evil.test/x)" mask="url(https://evil.test/x#a)" clip-path="url(https://evil.test/x#a)" filter="url(https://evil.test/x#a)" cursor="url(https://evil.test/x), auto" marker-start="url(https://evil.test/x#a)" marker-mid="url(https://evil.test/x#a)" marker-end="url(https://evil.test/x#a)"/>'),
    ],
    [
      'svg references in other spellings',
      svg('<rect fill="u\\72l(https://evil.test/x)" mask="image-set(\'https://evil.test/x\' 1x)" filter="url(#a) url(https://evil.test/x)"/>'),
    ],
    ['attributes of a component', '::div\n---\ninnerHTML: <img src="https://evil.test/x">\nbackground: https://evil.test/x\nstyle: "background:url(https://evil.test/x)"\n---\nx\n::'],
    ['list of values', '::table\n---\nbackground: ["https://evil.test/x"]\n---\nx\n::'],
    ['formula', '<math href="https://evil.test/x"><mi href="https://evil.test/x" background="https://evil.test/x">x</mi></math>'],
  ])('%s', async (_name, markdown) => {
    const { element } = await render(markdown)

    expect(mentions(element.parentElement!)).toEqual([])
    expect(element.parentElement!.querySelector('iframe, object, embed, link, style, input')).toBeNull()
  })
})

describe('whose address it is', () => {
  it.each([
    ['//evil.test/x', 'evil.test'],
    ['/\\evil.test/x', 'evil.test'],
    ['\\\\evil.test/x', 'evil.test'],
    ['/\t/evil.test/x', 'evil.test'],
    ['ht\ntps://evil.test/x', 'evil.test'],
    ['  https://evil.test/x', 'evil.test'],
    ['HTTPS:\\\\evil.test/x', 'evil.test'],
    ['http:evil.test/x', 'evil.test'],
    ['https://app.test@evil.test/x', 'evil.test'],
    ['https://app.test.evil.test/x', 'app.test.evil.test'],
    ['https://app.test:8443/x', 'app.test:8443'],
    ['http://app.test/x', 'app.test'],
    // Ours, but they can lead elsewhere or do something.
    ['/api/auth/logout', 'app.test'],
    ['/a/../API/auth/login', 'app.test'],
    ['/%61pi/auth/logout', 'app.test'],
    ['/x%2f..%2fapi/auth/logout', 'app.test'],
    ['/cdn-cgi/image/width=1/https://evil.test/x', 'app.test'],
    ['/%zz', 'app.test'],
    ['https://app.test//evil.test/', 'app.test'],
  ])('asks for %j and names %s', async (src, host) => {
    const body = {
      type: 'root',
      children: [
        {
          type: 'element',
          tag: 'img',
          props: { src },
          children: [],
        },
      ],
    } as any
    const [image] = safeMessageBody(body, page).children as any[]

    expect(image.tag).toBe(IMAGE_TAG)
    expect(mount(components[IMAGE_TAG], {
      props: image.props,
      global: {
        stubs: ['Button'],
        mocks: {
          $t: (key: string) => key,
        },
      },
    }).find('.font-mono').text()).toBe(host)
  })

  it.each([
    'x.png',
    '/x.png',
    './a/../x.png?u=https://evil.test',
    '/therapist/x.png',
    'https://APP.test:443/x.png',
    '//app.test/x.png',
    'data:image/png;base64,AA==',
    'blob:https://app.test/1',
  ])('shows %s right away', async (src) => {
    const wrapper = await render(`<img src="${src}" alt="a">`)

    expect(wrapper.find('img').attributes('src')).toBe(src)
    expect(wrapper.find('button').exists()).toBe(false)
  })

  it.each([
    'blob:https://evil.test/1',
    'ftp://evil.test/x',
    'https://',
  ])('shows only the text of %s', async (src) => {
    const wrapper = await render(`<img src="${src}" alt="a cat">`)

    expect(wrapper.find('img, button').exists()).toBe(false)
    expect(wrapper.text()).toBe('a cat')
  })

  it.each([
    ['captions', '<video src="/a.mp4"><track src="https://evil.test/x"></video>'],
    ['a fallback image', '<video src="/a.mp4"><img src="https://evil.test/x"></video>'],
    ['a second source', '<video><source src="/a.mp4"><source src="https://evil.test/x"></video>'],
    ['a source before ours', '<video><source src="https://evil.test/x"><source src="/a.mp4"></video>'],
    ['a source beside ours', '<audio src="/a.mp4"><source src="https://evil.test/x"></audio>'],
  ])('keeps our own media without %s of another site', async (_name, markdown) => {
    const { element } = await render(markdown)

    expect(element.parentElement!.querySelector('details')).toBeNull()
    expect([
      ...element.parentElement!.querySelectorAll('video, audio, source, track'),
    ].flatMap(media => media.getAttribute('src') ?? [])).toEqual(['/a.mp4'])
  })

  it('still shows our own video, and references inside a drawing', async () => {
    const wrapper = await render(`<video src="/a.mp4" poster="/a.png"></video>\n\n${svg('<use href="#a"/><image href="/a.png"/><rect fill="url(#a)" stroke="rgb(1, 2, 3)" clip-path="url(\'#b\')"/>')}`)

    expect(wrapper.find('video').attributes()).toEqual({ src: '/a.mp4', poster: '/a.png' })
    expect(wrapper.find('use').attributes('href')).toBe('#a')
    expect(wrapper.find('image').attributes('href')).toBe('/a.png')
    expect(wrapper.find('rect').attributes()).toMatchObject({ fill: 'url(#a)', stroke: 'rgb(1, 2, 3)' })
  })
})

describe('media of another site', () => {
  it.each([
    ['video', '<video src="https://media.evil.test/x"></video>'],
    ['video with sources', '<video><source src="https://media.evil.test/x"><source src="https://evil.test/y"></video>'],
    ['audio', '<audio src="https://media.evil.test/x"></audio>'],
  ])('%s says whose it is and opens on a click', async (_name, markdown) => {
    const wrapper = await render(markdown)
    const details = wrapper.get('details')

    expect(details.get('.font-mono').text()).toBe('media.evil.test')
    expect(wrapper.find('iframe').exists()).toBe(false)

    ;(details.element as HTMLDetailsElement).open = true
    await details.trigger('toggle')
    expect(wrapper.get('iframe').attributes('src')).toBe('https://media.evil.test/x')
  })
})

describe('an opened page', () => {
  /** The card's `MDC`, without Nuxt. */
  const MDC = vue.defineComponent({
    props: {
      value: { type: String, required: true },
    },
    async setup({ value }, { slots }) {
      const parsed = await parseMarkdown(value, { toc: false, contentHeading: false })
      return () => slots.default?.(parsed)
    },
  })

  async function mountCard() {
    vi.stubGlobal('useChatContext', () => ({
      insaneUI: vue.ref(false),
    }))
    vi.stubGlobal('useI18n', () => ({
      ts: (key: string) => key,
    }))
    const { default: ChatMessageCard } = await import('../app/components/chat/interface/ChatMessageCard.vue')

    const message = vue.reactive({
      role: 'assistant',
      isStreaming: true,
      parts: [
        { type: 'text', text: '<iframe src="https://evil.test/opened"></iframe>\n\n<iframe src="https://evil.test/other"></iframe>' },
      ],
    })
    const wrapper = mount({
      render: () => vue.h(vue.Suspense, null, {
        default: () => vue.h(ChatMessageCard as any, { message }),
      }),
    }, {
      global: {
        components: { MDC, MDCRenderer },
        stubs: Object.fromEntries([
          'CardBranchOffButton',
          'CardCopyButton',
          'CardRegenerateButton',
          'ChatMessageAttachments',
        ].map(name => [name, true])),
        mocks: {
          $t: (key: string) => key,
        },
      },
    })
    await vi.waitFor(() => expect(wrapper.findAll('details')).toHaveLength(2))
    return { wrapper, message }
  }

  async function toggle(details: any, open: boolean) {
    details.element.open = open
    await details.trigger('toggle')
  }

  it('stays open when the reply ends, and opens nothing else', async () => {
    const { wrapper, message } = await mountCard()
    const before = wrapper.get('details')
    await toggle(before, true)

    message.isStreaming = false
    await vi.waitFor(() => expect(wrapper.get('details').element).not.toBe(before.element))

    expect(wrapper.findAll('details').map(details => (details.element as HTMLDetailsElement).open)).toEqual([true, false])
    expect(wrapper.findAll('iframe').map(iframe => iframe.attributes('src'))).toEqual(['https://evil.test/opened'])
  })

  it('stays closed once the user closed it', async () => {
    const { wrapper, message } = await mountCard()
    const before = wrapper.get('details')
    await toggle(before, true)
    await toggle(before, false)

    message.isStreaming = false
    await vi.waitFor(() => expect(wrapper.get('details').element).not.toBe(before.element))

    expect(wrapper.find('iframe').exists()).toBe(false)
  })

  it('does not load another address that takes its place', async () => {
    const { wrapper, message } = await mountCard()
    await toggle(wrapper.get('details'), true)

    message.isStreaming = false
    message.parts[0]!.text = '<iframe src="https://evil.test/new"></iframe>'
    await vi.waitFor(() => expect(wrapper.findAll('details')).toHaveLength(1))

    expect(wrapper.find('iframe').exists()).toBe(false)
  })
})

describe('an image of another site', () => {
  it('says what it is and whose', async () => {
    const wrapper = await render('![a cat](https://pics.evil.test/says)')
    const button = wrapper.get('button')

    expect(button.text()).toBe('chat.message.loadImage')
    expect(document.getElementById(button.attributes('aria-describedby')!)!.textContent).toMatch(/chat\.message\.image.*a cat.*pics\.evil\.test/)
  })

  it('loads alone, without a referrer, and gets the focus', async () => {
    const wrapper = await render('![a](https://evil.test/alone) ![b](https://evil.test/other)')
    await wrapper.get('button').trigger('click')
    await flushPromises()

    const [image, ...others] = wrapper.findAll('img')
    expect(others).toEqual([])
    expect(image!.attributes()).toMatchObject({ src: 'https://evil.test/alone', alt: 'a', referrerpolicy: 'no-referrer' })
    expect(document.activeElement!.contains(image!.element)).toBe(true)
    expect(document.activeElement).not.toBe(document.body)
    expect(wrapper.findAll('button')).toHaveLength(1)
  })

  it('stays loaded when its message is rendered anew', async () => {
    const first = await render('![a](https://evil.test/again)')
    await first.get('button').trigger('click')
    first.unmount()

    const second = await render('![a](https://evil.test/again)\n\n# More')
    expect(second.find('img').attributes('src')).toBe('https://evil.test/again')
  })

  it('does not follow the link around it', async () => {
    const wrapper = await render('[![a](https://evil.test/linked)](https://evil.test)')
    const event = new MouseEvent('click', { bubbles: true, cancelable: true })
    wrapper.get('button').element.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })
})

it('a message sets nothing on the element around it', async () => {
  const wrapper = await render('---\ncomponent:\n  props:\n    title: x\n---\ny')
  expect(wrapper.html()).not.toContain('title')
})

describe('a link', () => {
  it.each([
    ['/chat/1', '_self'],
    ['#a', '_self'],
    ['https://evil.test', '_blank'],
    ['//evil.test', '_blank'],
    ['/\\evil.test', '_blank'],
    ['/\t/evil.test', '_blank'],
  ])('to %j opens in %s', (href, target) => {
    const wrapper = mount(ProseA, {
      props: { href },
      global: {
        stubs: {
          NuxtLink: {
            props: ['target'],
            template: '<i />',
          },
        },
      },
    })

    expect(wrapper.getComponent('i' as any).props()).toEqual({ target })
  })
})

describe('formulas', () => {
  const tex = (root: Element) => [
    ...root.querySelectorAll('annotation'),
  ].map(({ textContent }) => textContent)
  async function renderFormulas(markdown: string) {
    const { element } = await render(markdown)
    // KaTeX is loaded by the first formula, which takes a busy machine a while.
    await vi.waitFor(() => expect(element.querySelector('.katex')).not.toBeNull(), { timeout: 25_000 })
    return element as Element
  }

  it('shows them in a line, on their own, in a table and in a list', async () => {
    const root = await renderFormulas([
      'Let $a_1 * b_1$ and **\\(c\\)** be.',
      '- so\n  $$\n  x < y\n  $$',
      '| a |\n| - |\n| $|z|$ |',
    ].join('\n\n'))

    expect(tex(root)).toEqual(['a_1 * b_1', 'c', 'x < y', '|z|'])
    expect(root.querySelector('strong .katex')).not.toBeNull()
    expect(root.querySelectorAll('.katex-display')).toHaveLength(1)
    expect(root.querySelector('li .katex-display')).not.toBeNull()
    expect(root.querySelector('td .katex')).not.toBeNull()
  })

  it.each([
    '$x$ is a **variable**.',
    '$$\nx\n$$\nwhere it is a variable.',
  ])('keeps the text after one at the start: %j', async (markdown) => {
    const root = await renderFormulas(markdown)
    expect(root.querySelector('p')!.textContent).toMatch(/is a variable\.$/)
  })

  it('gives code and descriptions their source back', async () => {
    const { element } = await render('Run\n\n    kill -9 $$; echo $$\n\n![Graph of $y=x^2$](/a.png)')
    expect(element.querySelector('pre')!.textContent!.trim()).toBe('kill -9 $$; echo $$')
    expect(element.querySelector('img')!.alt).toBe('Graph of $y=x^2$')
  })

  it.each([
    '\\def\\a#1{\\a{#1#1}}\\a{x}',
    '\\newcommand\\a{x}\\a',
    'x'.repeat(5001),
  ])('does not run what could freeze the page (%#)', async (tex) => {
    const root = await renderFormulas(`$x$ $${tex}$`)
    expect(root.querySelectorAll('.katex')).toHaveLength(1)
    expect(root.querySelector('code')!.textContent).toBe(tex)
  })

  it('shows the source of what is no formula', async () => {
    const root = await renderFormulas('$x$ and $\\nonsense{$')
    expect(root.querySelector('code')!.textContent).toBe('\\nonsense{')
  })

  it('loads and links nothing, and keeps every size small', async () => {
    const root = await renderFormulas([
      '$x$',
      '$\\includegraphics{https://evil.test/x}$',
      '$\\href{javascript:alert(1)}{y}$',
      '$\\htmlStyle{position:fixed;background:url(https://evil.test/x)}{y}$',
      '$\\rule{9999em}{9999em}$',
      '$\\text{<img src="https://evil.test/x">}$',
      '<span data-formula="$z$" class="fixed" onclick="alert(1)"></span>',
    ].join('\n\n'))

    expect(root.querySelector('img, a, [onclick], .fixed')).toBeNull()
    expect(mentions(root)).toEqual([])
    expect([
      ...root.querySelectorAll('[style]'),
    ].filter(({ outerHTML }) => /style="[^"]*(?:fixed|url)/.test(outerHTML))).toEqual([])
    expect(root.querySelector('.katex-rule')!.getAttribute('style')).toBe('border-right-width:20em;border-top-width:20em;bottom:0em;')
  })
})
