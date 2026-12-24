<script setup lang="ts">
import { computed, useRuntimeConfig } from '#imports'

const props = defineProps<{ id?: string }>()

const { headings } = useRuntimeConfig().public.mdc

const generate = computed(
  () => !!props.id && typeof headings?.anchorLinks === 'object' && !!headings.anchorLinks.h5,
)
</script>

<template>
  <h5 :id="props.id" class="prose-h5">
    <NuxtLink v-if="generate" :href="`#${id}`">
      <slot />
    </NuxtLink>
    <slot v-else />
  </h5>
</template>

<style scoped>
.prose-h5 {
  scroll-margin: 5rem;
  font-family: var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
  text-decoration: none;

  font-size: 0.92em;
  line-height: 1.25;
  font-weight: 500;
}

.prose-h5 > a {
  color: inherit;
  text-decoration: none;
}

.prose-h5 > a:hover {
  text-decoration: underline;
}
</style>
