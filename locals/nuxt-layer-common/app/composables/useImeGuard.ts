import { useEventListener } from '@vueuse/core'

/**
 * Tells whether a key belongs to an input method (Chinese, Japanese, ...), where Enter picks a word and
 * Escape drops it. Check it before anything else such a key does, also before `preventDefault()`.
 */
export function useImeGuard() {
  let endedAt = -Infinity
  useEventListener('compositionend', ({ timeStamp }) => { endedAt = timeStamp }, { capture: true })

  return function isImeKey(event: KeyboardEvent) {
    return event.isComposing
      // The deprecated way, which Safari still needs: it ends the composition before it reports the key.
      || event.keyCode === 229
      || event.timeStamp - endedAt < 50
  }
}
