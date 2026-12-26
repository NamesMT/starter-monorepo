import type { MDCElement, MDCNode, MDCRoot } from '@nuxtjs/mdc'
import { FORMULA_TAG, readFormula, unmarkFormulas } from './formulas'

export const EMBED_TAG = 'chat-embed'
export const IMAGE_TAG = 'chat-image'

/** `data-formula`, as the parser spells it. */
const FORMULA_PROP = 'dataFormula'

/** Elements that load another page; shown as `ChatMessageEmbed`. */
const pageTags = new Set(['iframe', 'frame', 'embed', 'object'])

const mathTags = [
  'math',
  'annotation',
  'merror',
  'mfrac',
  'mi',
  'mmultiscripts',
  'mn',
  'mo',
  'mover',
  'mpadded',
  'mphantom',
  'mroot',
  'mrow',
  'ms',
  'mspace',
  'msqrt',
  'mstyle',
  'msub',
  'msubsup',
  'msup',
  'mtable',
  'mtd',
  'mtext',
  'mtr',
  'munder',
  'munderover',
  'semantics',
]

/** The rest are sizes and offsets, which can blow a formula up over the conversation. */
const mathAttributes = new Set([
  'accent',
  'accentunder',
  'columnspan',
  'dir',
  'display',
  'displaystyle',
  'encoding',
  'fence',
  'form',
  'mathvariant',
  'rowspan',
  'separator',
  'stretchy',
  'xmlns',
])

/**
 * Without forms, dialogs and styles, which could fake a login page. `foreignObject`, animations and
 * `maction` are left out as they can smuggle in the rest.
 */
const allowedTags = new Set([
  // HTML
  ...[
    'a',
    'abbr',
    'address',
    'area',
    'article',
    'aside',
    'audio',
    'b',
    'bdi',
    'bdo',
    'blockquote',
    'br',
    'caption',
    'cite',
    'code',
    'col',
    'colgroup',
    'data',
    'dd',
    'del',
    'details',
    'dfn',
    'div',
    'dl',
    'dt',
    'em',
    'figcaption',
    'figure',
    'footer',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'header',
    'hgroup',
    'hr',
    'i',
    'img',
    'ins',
    'kbd',
    'li',
    'main',
    'map',
    'mark',
    'menu',
    'meter',
    'nav',
    'ol',
    'p',
    'picture',
    'pre',
    'progress',
    'q',
    'rp',
    'rt',
    'ruby',
    's',
    'samp',
    'section',
    'small',
    'source',
    'span',
    'strong',
    'sub',
    'summary',
    'sup',
    'table',
    'tbody',
    'td',
    'template',
    'tfoot',
    'th',
    'thead',
    'time',
    'tr',
    'track',
    'u',
    'ul',
    'var',
    'video',
    'wbr',
  ],
  // SVG, as the parser spells it
  ...[
    'svg',
    'circle',
    'clip-path',
    'defs',
    'desc',
    'ellipse',
    'g',
    'image',
    'line',
    'linear-gradient',
    'marker',
    'mask',
    'path',
    'pattern',
    'polygon',
    'polyline',
    'radial-gradient',
    'rect',
    'stop',
    'symbol',
    'text',
    'title',
    'tspan',
    'use',
  ],
  ...mathTags,
  // MDC's `{{ value }}`
  'binding',
])

/**
 * Keeps a message to known elements, because its author is not trusted: a shared thread or a
 * manipulated reply could otherwise run scripts here.
 *
 * Nothing loads from another site before a click either: the address could carry the conversation there.
 *
 * An allow list, as the renderer turns other spellings into the real thing (`::i-frame`,
 * `<x:script>`) and `::name` into any global component. Unknown elements keep only their content.
 * The card also confines painting to the message, in case one still gets to place itself.
 */
export function safeMessageBody(body: MDCRoot, pageUrl: string): MDCRoot {
  return {
    ...body,
    children: body.children.map(child => safeNode(child, pageUrl)),
  } as MDCRoot
}

/** Without the settings of the renderer itself, which are not for a message to choose. */
export function safeMessageData(data: Record<string, any> = {}) {
  return {
    ...data,
    component: undefined,
    mdc: undefined,
  }
}

function safeNode(node: MDCNode, pageUrl: string): MDCNode {
  if (node.type === 'text') {
    return {
      ...node,
      value: unmarkFormulas(node.value),
    }
  }
  if (node.type === 'comment')
    return node

  if (pageTags.has(node.tag))
    return embed(node.props?.src ?? node.props?.data)

  if (typeof node.props?.[FORMULA_PROP] === 'string') {
    return {
      type: 'element',
      tag: FORMULA_TAG,
      props: readFormula(node.props[FORMULA_PROP]),
      children: [],
    }
  }

  if (node.tag === 'video' || node.tag === 'audio') {
    const addresses = [node, ...node.children].flatMap(child => child === node || ('tag' in child && child.tag === 'source')
      ? child.props?.src ?? []
      : [])
    // With one of ours it stays a player, and `safeProps` drops the others.
    if (addresses.length && !addresses.some(src => loadsUnasked(src, pageUrl)))
      return embed(addresses[0])
  }

  if (node.tag === 'img' && node.props?.src !== undefined && !loadsUnasked(node.props.src, pageUrl)) {
    const { src, alt, title, width, height } = node.props
    return {
      type: 'element',
      tag: IMAGE_TAG,
      props: {
        src,
        alt: alt && unmarkFormulas(String(alt)),
        title,
        width,
        height,
      },
      children: [],
    }
  }

  // A task list's checkbox
  if (node.tag === 'input' && node.props?.type === 'checkbox') {
    return {
      type: 'element',
      tag: 'input',
      props: { type: 'checkbox', checked: !!node.props.checked, disabled: true },
      children: [],
    }
  }

  if (node.tag === 'style' && isHighlightCss(node))
    return { ...node, props: {} }

  const children = (node.children ?? []).map(child => safeNode(child, pageUrl))
  return allowedTags.has(node.tag)
    ? {
        ...node,
        props: safeProps(node, pageUrl),
        children,
      }
    : {
        type: 'element',
        tag: 'span',
        props: {},
        children,
      }
}

function embed(src: unknown): MDCElement {
  return {
    type: 'element',
    tag: EMBED_TAG,
    props: { src },
    children: [],
  }
}

/**
 * Our own API can redirect to another site or act on a request, such as `/api/auth/logout`.
 * Cloudflare's `/cdn-cgi/image/` can fetch from another site.
 */
const riskyPath = /^[/\\]{2}|[/\\](?:api|cdn-cgi)(?:[/\\]|$)/i

/** Whether an address may load without a click: ours, or inline. */
function loadsUnasked(src: unknown, pageUrl: string) {
  if (typeof src !== 'string' || !URL.canParse(src, pageUrl))
    return false

  const url = new URL(src, pageUrl)
  if (url.protocol === 'data:')
    return true

  try {
    return url.origin === new URL(pageUrl).origin && !riskyPath.test(decodeURIComponent(url.pathname))
  }
  catch {
    return false
  }
}

/** Attributes, without `-` and `:`, that load an address. `href` does too, except on links. */
const addressAttributes = new Set([
  'src',
  'poster',
  'background',
  'href',
  'xlinkhref',
])

/** Lists of addresses, and requests that report a click or a view to someone. */
const droppedAttributes = new Set(['srcset', 'ping', 'attributionsrc'])

/** SVG attributes that take CSS, which can load an address in many spellings. */
const paintAttributes = new Set([
  'fill',
  'stroke',
  'mask',
  'clippath',
  'filter',
  'cursor',
  'marker',
  'markerstart',
  'markermid',
  'markerend',
])

/** No function, or only a color or a reference inside the message. */
const localPaint = /^(?:[^(]*|(?:url\((["']?)#[\w:.-]+\1\)|(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch))\([^()]*\))\s*[#\w-]*)$/i

function mayLoad(tag: string, attribute: string, value: unknown, pageUrl: string) {
  const name = attribute.replace(/[-:]/g, '')
  if (droppedAttributes.has(name))
    return false
  if (paintAttributes.has(name))
    return typeof value === 'string' && localPaint.test(value.trim())
  if (!addressAttributes.has(name))
    return true

  if (name.endsWith('href') && tag !== 'image') {
    // `use` copies what it points to into the page, and that can load more.
    return tag === 'a' || tag === 'area' || (typeof value === 'string' && value.startsWith('#'))
  }
  return loadsUnasked(value, pageUrl)
}

/** Classes the markdown parser and the code highlighter set themselves. */
const parserClass = /^(?:language-\S+|shiki(?:-themes)?|line|highlight|contains-task-list|task-list-item|footnotes|sr-only|data-footnote-backref)$/

/** Drops what loads from another site or changes the look or place of an element, and every bound (`:x`, `v-x`, `@x`) attribute. */
function safeProps({ tag, props = {} }: MDCElement, pageUrl: string) {
  const safe: Record<string, any> = {}
  for (const [key, value] of Object.entries(props)) {
    const name = key.toLowerCase()
    if (!/^[a-z_]/.test(name) || name.startsWith('v-') || name === 'popover' || name === 'overflow')
      continue
    if (mathTags.includes(tag) && !mathAttributes.has(name))
      continue
    if (!mayLoad(tag, name, value, pageUrl))
      continue

    if (name === 'class' || name === 'classname') {
      safe[key] = [value].flat().join(' ').split(/\s+/).filter(token => parserClass.test(token))
    }
    else if (name === 'style') {
      safe[key] = String(value).split(';').filter(rule => /^\s*(?:--shiki-[\w-]+|color|background-color)\s*:\s*[#\w-]+\s*$/.test(rule)).join(';')
    }
    else {
      safe[key] = typeof value === 'string'
        ? unmarkFormulas(value)
        : value
    }
  }
  return safe
}

/** Whether this is the stylesheet the code highlighter adds: colours of `.shiki` tokens only. */
function isHighlightCss({ children }: MDCElement) {
  const css = children.map(child => child.type === 'text'
    ? child.value
    : '<').join('')
  return css.split('}').every(rule => !rule.trim()
    || /^[\w\s.,-]*\.shiki span\s*\{(?:\s*(?:color|background|font-style|font-weight|text-decoration):\s*var\(--shiki-[\w-]+\);)*\s*$/.test(rule))
}

/** The web address of something to load on a click, or nothing when it has none. */
export function resolveAddress(src: unknown, pageUrl: string) {
  if (typeof src !== 'string' || !URL.canParse(src, pageUrl))
    return undefined

  const url = new URL(src, pageUrl)
  return url.protocol === 'https:' || url.protocol === 'http:'
    ? url
    : undefined
}

/** The address of an embed and how strictly to confine it, or nothing when it cannot be opened. */
export function resolveEmbed(src: unknown, pageUrl: string) {
  const url = resolveAddress(src, pageUrl)
  if (!url)
    return undefined

  const sandbox = [
    'allow-scripts',
    'allow-popups',
    'allow-popups-to-escape-sandbox',
    'allow-presentation',
  ]
  // Players need their own storage. Our own pages must not get it: with scripts, they could reach
  // the chat around them.
  if (url.origin !== new URL(pageUrl).origin)
    sandbox.push('allow-same-origin')

  return {
    href: url.href,
    host: url.host,
    sandbox: sandbox.join(' '),
  }
}
