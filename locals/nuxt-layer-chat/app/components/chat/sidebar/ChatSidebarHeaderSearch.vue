<script setup lang="ts">
const searchInput = defineModel<string>({ required: true })
</script>

<template>
  <div class="text-sm px-3 border border-input rounded-md bg-surface-50 flex gap-2 h-9 transition-colors items-center focus-within:border-ring dark:bg-surface-950/50">
    <div class="i-hugeicons:bubble-chat-search shrink-0" />
    <input v-model="searchInput" type="text" :placeholder="$ts('chat.sidebar.search.placeholder')" :aria-label="$ts('chat.sidebar.search.placeholder')" class="outline-none bg-transparent w-full">
    <Button v-show="searchInput" class="shrink-0 size-6" variant="ghost" size="icon" :aria-label="$ts('chat.sidebar.search.clear')" @click="searchInput = ''">
      <div class="i-hugeicons:cancel-01" />
    </Button>
  </div>
</template>
