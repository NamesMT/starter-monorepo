<script setup lang="ts">
defineProps<{
  title?: string
  subtitle?: string
}>()
</script>

<template>
  <section class="flex flex-col gap-3">
    <h1 class="text-4xl kit-title font-semibold">
      {{ title }}
    </h1>
    <p class="text-lg text-muted-foreground max-w-xl">
      {{ subtitle }}
    </p>
    <slot />
  </section>
</template>
