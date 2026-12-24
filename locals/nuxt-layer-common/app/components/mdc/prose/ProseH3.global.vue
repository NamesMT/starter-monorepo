<script setup lang="ts">
import { computed, useRuntimeConfig } from '#imports'

const props = defineProps<{ id?: string }>()

const { headings } = useRuntimeConfig().public.mdc

const generate = computed(
  () => !!props.id && typeof headings?.anchorLinks === 'object' && !!headings.anchorLinks.h3,
)
</script>

<template>
  <h3 :id="props.id" class="prose-h3">
    <NuxtLink v-if="generate" :href="`#${id}`">
      <slot />
    </NuxtLink>
    <slot v-else />
  </h3>
</template>

<style scoped>
.prose-h3 {
  scroll-margin: 5rem;
  font-family: var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
  text-decoration: none;

  font-size: 1.12em;
  line-height: 1.25;
  font-weight: 500;
  margin: 1.5rem 0 0.5em;
}

.prose-h3 > a {
  color: inherit;
  text-decoration: none;
}

.prose-h3 > a:hover {
  text-decoration: underline;
}
</style>
