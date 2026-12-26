import { shallowRef } from 'vue'

type Katex = typeof import('katex')['default']

const katex = shallowRef<Katex>()
let loading: Promise<unknown> | undefined

/** KaTeX, which is only loaded once a message has a formula. */
export function useKatex() {
  loading ??= Promise.all([
    import('katex'),
    import('katex/dist/katex.min.css'),
  ]).then(([module]) => { katex.value = module.default }).catch((error) => {
    // The next formula tries again.
    loading = undefined
    console.error('Failed to load KaTeX:', error)
  })
  return katex
}
