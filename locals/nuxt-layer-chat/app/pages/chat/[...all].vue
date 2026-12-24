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
    <!-- <div v-if="!$auth.loggedIn" class="h-full w-full flex items-center justify-center text-xl">
      {{ $t('pages.chat.loginPrompt') }}
    </div> -->

    <ChatRootApp />
  </div>
</template>
