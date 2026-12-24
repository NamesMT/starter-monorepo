<script setup lang="ts">
import type { ConvexVueContext } from 'convex-vue'

definePageMeta({
  title: 'pages.test.title',
})

const convexVueContext = inject<ConvexVueContext>('convex-vue')
</script>

<template>
  <div class="pb-6 flex flex-col gap-8 max-w-2xl w-full">
    <div>
      <h1 class="text-3xl kit-title font-semibold mb-3">
        {{ $t('pages.test.title') }}
      </h1>
      <p class="text-lg text-muted-foreground">
        {{ $t('pages.test.description') }}
      </p>
    </div>

    <section class="kit-plate p-6">
      <h2 class="kit-title mb-5">
        {{ $t('pages.test.section.convex.title') }}
      </h2>
      <p v-if="!convexVueContext?.clientRef?.value" class="text-destructive font-medium">
        {{ $t('pages.test.section.convex.status.notFound') }}
      </p>
      <ConvexIntegrationTest v-else />
    </section>
  </div>
</template>
