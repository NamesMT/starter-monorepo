<script setup lang="ts">
import { computed } from '#imports'

const props = defineProps<{
  /** Missing when the markdown has none or the sanitizer removed it. */
  href?: string
  external?: boolean
}>()

/** Ours, not `//host` in any spelling a browser accepts: another site is not even prefetched. */
const refinedTarget = computed(() => /^(?:#|\/(?![/\\\s]))/.test(props.href ?? '')
  ? '_self'
  : '_blank')
</script>

<template>
  <NuxtLink
    v-if="props.href"
    :href="props.href"
    :target="refinedTarget"
    :external="props.external"
    :no-prefetch="refinedTarget === '_blank'"
    class="prose-a"
  >
    <slot />
  </NuxtLink>
  <span v-else><slot /></span>
</template>

<style scoped>
.prose-a {
  color: inherit;
  font-weight: 500;
  text-decoration: underline;
  text-decoration-color: color-mix(in oklab, currentColor 40%, transparent);
  text-underline-offset: 4px;
}

.prose-a:hover {
  color: var(--mdc-active-link);
  text-decoration-color: currentColor;
}

.prose-a:has(code) {
  text-decoration: none !important;
}
</style>
