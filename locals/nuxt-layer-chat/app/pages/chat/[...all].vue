<script setup lang="ts">
import ChatRootApp from '#layers/nuxt-layer-chat/app/components/chat/ChatRootApp.vue'

definePageMeta({
  title: 'pages.chat.title',
  description: 'pages.chat.description',
  // One key for every thread: a new chat gets its address while it streams, and must not remount.
  key: 'chat',
  layout: 'basic',
  middleware: [
    // Before any query: read as a guest, a signed-in visitor's threads look deleted.
    () => useNuxtApp().$authReady,
    'accept-shared-thread',
  ],
})

const isDev = import.meta.dev
const { convexUrl } = useRuntimeConfig().public
</script>

<template>
  <div class="flex w-full items-center justify-center">
    <ChatRootApp v-if="convexUrl" />
    <p v-else class="text-muted-foreground p-5 text-center">
      {{ $t('pages.chat.notConfigured') }}
      <template v-if="isDev">
        See apps/backend-convex/README.md.
      </template>
    </p>
  </div>
</template>
