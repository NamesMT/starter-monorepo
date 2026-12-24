import type { MDCNode, MDCRoot } from '@nuxtjs/mdc'

export const EMBED_TAG = 'chat-embed'

/** Elements that load another page; shown as `ChatMessageEmbed`. */
const pageTags = new Set(['iframe', 'frame', 'embed', 'object'])

/** `foreignObject`, animations and `maction` are left out, as they can smuggle in the rest. */
const allowedTags = new Set([
  // HTML
  ...['a', 'abbr', 'address', 'area', 'article', 'aside', 'audio', 'b', 'bdi', 'bdo', 'blockquote', 'br', 'button', 'canvas', 'caption', 'cite', 'code', 'col', 'colgroup', 'data', 'datalist', 'dd', 'del', 'details', 'dfn', 'dialog', 'div', 'dl', 'dt', 'em', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'i', 'img', 'input', 'ins', 'kbd', 'label', 'legend', 'li', 'link', 'main', 'map', 'mark', 'menu', 'meter', 'nav', 'ol', 'optgroup', 'option', 'output', 'p', 'picture', 'pre', 'progress', 'q', 'rp', 'rt', 'ruby', 's', 'samp', 'section', 'select', 'small', 'source', 'span', 'strong', 'style', 'sub', 'summary', 'sup', 'table', 'tbody', 'td', 'template', 'textarea', 'tfoot', 'th', 'thead', 'time', 'tr', 'track', 'u', 'ul', 'var', 'video', 'wbr'],
  // SVG, as the parser spells it
  ...['svg', 'circle', 'clip-path', 'defs', 'desc', 'ellipse', 'g', 'image', 'line', 'linear-gradient', 'marker', 'mask', 'path', 'pattern', 'polygon', 'polyline', 'radial-gradient', 'rect', 'stop', 'symbol', 'text', 'title', 'tspan', 'use'],
  // MathML
  ...['math', 'annotation', 'merror', 'mfrac', 'mi', 'mmultiscripts', 'mn', 'mo', 'mover', 'mpadded', 'mphantom', 'mroot', 'mrow', 'ms', 'mspace', 'msqrt', 'mstyle', 'msub', 'msubsup', 'msup', 'mtable', 'mtd', 'mtext', 'mtr', 'munder', 'munderover', 'semantics'],
  // MDC's `{{ value }}`
  'binding',
])

/**
 * Keeps a message to known elements, because its author is not trusted: a shared thread or a
 * manipulated reply could otherwise run scripts here.
 *
 * An allow list, as the renderer turns other spellings into the real thing (`::i-frame`,
 * `<x:script>`) and `::name` into any global component. Unknown elements keep only their content.
 */
export function safeMessageBody(body: MDCRoot): MDCRoot {
  return { ...body, children: body.children.map(safeNode) } as MDCRoot
}

function safeNode(node: MDCNode): MDCNode {
  if (node.type === 'text' || node.type === 'comment')
    return node

  if (pageTags.has(node.tag))
    return { ...node, tag: EMBED_TAG, props: { ...node.props, src: node.props?.src ?? node.props?.data }, children: [] }

  const children = (node.children ?? []).map(safeNode)
  return allowedTags.has(node.tag)
    ? { ...node, children }
    : { type: 'element', tag: 'span', props: {}, children }
}

/** The address of an embed and how strictly to confine it, or nothing when it cannot be opened. */
export function resolveEmbed(src: unknown, pageUrl: string) {
  if (typeof src !== 'string' || !URL.canParse(src, pageUrl))
    return undefined

  const url = new URL(src, pageUrl)
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return undefined

  const sandbox = ['allow-scripts', 'allow-popups', 'allow-popups-to-escape-sandbox', 'allow-presentation']
  // Players need their own storage. Our own pages must not get it: with scripts, they could reach
  // the chat around them.
  if (url.origin !== new URL(pageUrl).origin)
    sandbox.push('allow-same-origin')

  return { href: url.href, host: url.host, sandbox: sandbox.join(' ') }
}
