import type Lenis from 'lenis'
import { sleep } from '@namesmt/utils'
import { countdown } from 'kontroll'

export interface ScrollToBottomOptions {
  smooth?: boolean
  /** Only while the reader follows, see `isFollowing`. */
  maybe?: boolean
  /** How often to look again for content that rendered late. */
  tries?: number
}

/** How near the end counts as being there, in pixels: rounding and late content can leave a small gap. */
const END_GAP = 60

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

  /** Off once the reader goes up, until they are back at the end or ask to go there. */
  let isFollowing = true
  watch(scrollY, (top, lastTop) => {
    const el = lenisRef.value?.$el
    if (!el)
      return

    const gap = el.scrollHeight - el.clientHeight - top
    // A list that got shorter also moves up, but to its end.
    if (top < lastTop && gap > 1)
      isFollowing = false
    else if (gap <= END_GAP)
      isFollowing = true
  }, { flush: 'sync' })

  function scrollToBottom({ smooth = true, maybe = false, tries = 0 }: ScrollToBottomOptions = {}) {
    if (!maybe)
      isFollowing = true
    if (!lenisRef.value || !isFollowing)
      return

    const l = lenisRef.value
    const scrollHeight = l.$el.scrollHeight

    if (scrollHeight !== l.lenis.limit + l.$el.clientHeight) {
      l.lenis.resize()
      ++tries
    }

    smooth
      ? l.lenis.scrollTo(scrollHeight)
      : l.$el.scrollTop = scrollHeight

    if (tries > 1) {
      countdown(250, () => {
        sleep(0).then(() => scrollToBottom({
          smooth,
          maybe: true,
          tries: tries - 1,
        }))
      }, { key: 'dSB', replace: true })
    }
  }

  return { lenisRef, nearTopBottom, scrollToBottom }
}
