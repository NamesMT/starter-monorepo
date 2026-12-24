<script setup lang="ts">
import { computed, useRuntimeConfig } from '#imports'

const props = defineProps<{ id?: string }>()

const { headings } = useRuntimeConfig().public.mdc

const generate = computed(
  () => !!props.id && typeof headings?.anchorLinks === 'object' && !!headings.anchorLinks.h4,
)
</script>

<template>
  <h4 :id="props.id" class="prose-h4">
    <NuxtLink v-if="generate" :href="`#${id}`">
      <slot />
    </NuxtLink>
    <slot v-else />
  </h4>
</template>

<style scoped>
.prose-h4 {
  scroll-margin: 5rem;
  font-family: var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
  text-decoration: none;

  font-size: 1.12em;
  line-height: 1.25;
  font-weight: 800;
  margin: 1rem 0 0.5em;
}

.prose-h4 > a {
  color: inherit;
  text-decoration: none;
}

.prose-h4 > a:hover {
  text-decoration: underline;
}
</style>
