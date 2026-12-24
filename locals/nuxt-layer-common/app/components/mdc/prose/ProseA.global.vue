<script setup lang="ts">
import { computed } from '#imports'

const props = defineProps<{
  /** Missing when the markdown has none or the sanitizer removed it. */
  href?: string
  external?: boolean
}>()

const refinedTarget = computed(() => {
  if (props.href?.startsWith('/') && !props.href.startsWith('//'))
    return '_self'
  if (props.href?.startsWith('#'))
    return '_self'
  return '_blank'
})
</script>

<template>
  <NuxtLink v-if="props.href" :href="props.href" :target="refinedTarget" :external="props.external" class="prose-a">
    <slot />
  </NuxtLink>
  <span v-else><slot /></span>
</template>

<style scoped>
.prose-a {
  color: inherit;
  text-decoration: underline dotted;
  text-underline-offset: 4px;
}

.prose-a:hover {
  text-decoration: underline;
  color: var(--mdc-active-link);
}

.prose-a:has(code) {
  text-decoration: none !important;
}
</style>
