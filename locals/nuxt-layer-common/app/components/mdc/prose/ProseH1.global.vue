<script setup lang="ts">
import { computed, useRuntimeConfig } from '#imports'

const props = defineProps<{ id?: string }>()

const { headings } = useRuntimeConfig().public.mdc

const generate = computed(
  () => !!props.id && typeof headings?.anchorLinks === 'object' && !!headings.anchorLinks.h1,
)
</script>

<template>
  <h1 :id="props.id" class="prose-h1">
    <NuxtLink v-if="generate" :href="`#${id}`">
      <slot />
    </NuxtLink>
    <slot v-else />
  </h1>
</template>

<style scoped>
.prose-h1 {
  scroll-margin: 5rem;
  font-family: var(--font-display);
  letter-spacing: -0.02em;
  text-wrap: balance;
  text-decoration: none;

  line-height: 1.25;
  font-weight: 800;
  font-size: 1.9em;
  margin: 1rem 0;
}

.prose-h1 > a {
  color: inherit;
  text-decoration: none;
}

.prose-h1 > a:hover {
  text-decoration: underline;
}
</style>
