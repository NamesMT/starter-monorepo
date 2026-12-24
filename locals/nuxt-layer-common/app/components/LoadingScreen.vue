<script setup lang="ts">
const isDev = import.meta.dev
</script>

<template>
  <div class="bg-background flex flex-col items-center inset-0 justify-center fixed z-50">
    <div class="loading-blocks mb-5 flex gap-1.5" aria-hidden="true">
      <div class="rounded-sm bg-primary size-6 elevate-part" />
      <div class="rounded-sm bg-primary size-6 elevate-part" />
      <div class="rounded-full bg-secondary size-6 elevate-part" />
    </div>
    <p class="text-muted-foreground font-medium" role="status">
      {{ $t('components.loadingScreen.loadingText') }}
    </p>

    <!-- IsSST Section -->
    <div v-if="isDev" class="kit-plate mt-20 p-5 max-w-2xl w-full">
      <h2 class="kit-title mb-3">
        {{ $t('pages.home.section.sst.title') }}
      </h2>
      <IsSST />
    </div>
  </div>
</template>

<style scoped>
@media (prefers-reduced-motion: no-preference) {
  .loading-blocks > * {
    animation: hop 1.1s cubic-bezier(0.3, 0, 0.3, 1) infinite;
  }
  .loading-blocks > :nth-child(2) {
    animation-delay: 0.12s;
  }
  .loading-blocks > :nth-child(3) {
    animation-delay: 0.24s;
  }
}

@keyframes hop {
  0%,
  55%,
  100% {
    transform: none;
  }
  25% {
    transform: translateY(-14px);
  }
}
</style>
