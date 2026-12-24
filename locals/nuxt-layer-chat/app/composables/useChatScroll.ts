import type Lenis from 'lenis'
import { sleep } from '@namesmt/utils'
import { countdown } from 'kontroll'

export interface ScrollToBottomOptions {
  smooth?: boolean
  /** Only when the user was already going down. */
  maybe?: boolean
  /** How often to look again for content that rendered late. */
  tries?: number
  lastScrollTop?: number
}

/** The scroll container of the message list. */
export function useChatScroll() {
  // Lenis have bug with useTemplateRef
  const lenisRef = ref<{ $el: HTMLElement, lenis: Lenis }>()
  const { y: scrollY } = useScroll(computed(() => lenisRef.value?.$el))
  const nearTopBottom = computed(() => {
    const el = lenisRef.value?.$el
    const lenis = lenisRef.value?.lenis
    if (!el || !lenis)
      return [null, null]

    const currentScroll = Math.ceil(lenis.targetScroll || scrollY.value)

    const gapFromTop = currentScroll
    const gapFromBottom = el.scrollHeight - el.clientHeight - currentScroll

    const nearTop = gapFromTop < 369
    const nearBottom = gapFromBottom < 369
    return [
      nearTop && gapFromTop + 1,
      nearBottom && gapFromBottom + 1,
      lenis.targetScroll,
      scrollY.value,
    ]
  })

  function scrollToBottom({ smooth = true, maybe = false, tries = 0, lastScrollTop = 0 }: ScrollToBottomOptions = {}) {
    if (!lenisRef.value)
      return

    const l = lenisRef.value
    const scrollHeight = l.$el.scrollHeight

    // Allow user to try escape the tries
    if (tries && (l.$el.scrollTop < lastScrollTop))
      tries = 0

    if (!maybe)
      l.lenis.direction = 1
    else if (l.lenis.direction !== 1)
      return

    if (scrollHeight !== l.lenis.limit + l.$el.clientHeight) {
      l.lenis.resize()
      ++tries
    }

    smooth
      ? l.lenis.scrollTo(scrollHeight)
      : l.$el.scrollTop = scrollHeight

    lastScrollTop = l.$el.scrollTop

    if (tries > 1) {
      countdown(250, () => {
        sleep(0).then(() => scrollToBottom({
          smooth,
          maybe,
          tries: tries - 1,
          lastScrollTop,
        }))
      }, { key: 'dSB', replace: true })
    }
  }

  return { lenisRef, nearTopBottom, scrollToBottom }
}
