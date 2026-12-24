import type { MDCNode, MDCRoot } from '@nuxtjs/mdc'

export const EMBED_TAG = 'chat-embed'

const pageTags = new Set(['iframe', 'frame', 'frameset', 'embed', 'object', 'portal', 'fencedframe'])

/**
 * Renames every element that loads another page, so messages show `ChatMessageEmbed` instead, and
 * drops `<meta>`, whose refresh would send the whole tab away.
 *
 * Done on the tree, not with the renderer's tag map: `::i-frame` misses the map, but the renderer
 * still turns it into an iframe.
 */
export function collapseEmbeds(body: MDCRoot): MDCRoot {
  return { ...body, children: body.children.map(collapseNode) } as MDCRoot
}

function collapseNode(node: MDCNode): MDCNode {
  if (node.type !== 'element')
    return node

  const name = node.tag.replace(/[^a-z]/gi, '').toLowerCase()
  if (name === 'meta')
    return { type: 'text', value: '' }
  if (pageTags.has(name))
    return { ...node, tag: EMBED_TAG, props: { ...node.props, src: node.props?.src ?? node.props?.data }, children: [] }

  return { ...node, children: node.children.map(collapseNode) }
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
