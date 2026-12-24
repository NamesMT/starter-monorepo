<script setup lang="ts">
import ChatRootApp from '#layers/nuxt-layer-chat/app/components/chat/ChatRootApp.vue'

definePageMeta({
  title: 'pages.chat.title',
  layout: 'basic',
  middleware: ['accept-shared-thread'],
})
</script>

<template>
  <div class="flex w-full items-center justify-center">
    <ChatRootApp />
  </div>
</template>
