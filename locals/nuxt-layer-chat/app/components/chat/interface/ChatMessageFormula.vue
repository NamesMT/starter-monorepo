<script setup lang="ts">
import { useKatex } from '#layers/nuxt-layer-chat/app/utils/chat/katex'

defineOptions({ inheritAttrs: false })

const { tex = '', display } = defineProps<{
  tex?: string
  /** On lines of its own. */
  display?: boolean
}>()

const katex = useKatex()

/** Macros of a message could double themselves until the tab is out of memory, and a long formula freezes it. */
const isRisky = computed(() => tex.length > 5000
  || /\\(?:[egx]?def|global|(?:future)?let|(?:re)?newcommand|providecommand)(?![a-z@])/i.test(tex))

/** Nothing while KaTeX loads, and for what it cannot or should not read. */
const html = computed(() => {
  if (isRisky.value)
    return undefined
  try {
    return katex.value?.renderToString(tex, {
      displayMode: display,
      // The author of a message is not trusted: no links, images or styles.
      trust: false,
      maxSize: 20,
      strict: 'ignore',
    })
  }
  catch {
    return undefined
  }
})
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- Made by KaTeX, which escapes the formula's text. -->
  <span v-if="html" v-html="html" />
  <code v-else class="whitespace-pre-wrap">{{ tex }}</code>
</template>
