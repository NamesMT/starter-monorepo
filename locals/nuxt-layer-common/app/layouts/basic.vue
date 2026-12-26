<script setup lang="ts">
usePageHead()
</script>

<template>
  <div>
    <div class="flex flex-col w-full min-h-dvh">
      <!-- NuxtPage -->
      <main id="app-body" class="flex grow">
        <slot />
      </main>
    </div>
  </div>
</template>
