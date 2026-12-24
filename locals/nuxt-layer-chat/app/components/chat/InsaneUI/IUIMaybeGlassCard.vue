<script setup lang="ts">
import IUIMaybeGlass from './IUIMaybeGlass.vue'

const chatContext = useChatContext()
</script>

<template>
  <IUIMaybeGlass
    :class="chatContext.insaneUI.value
      ? 'text-shadow bg-secondary/20 text-foreground dark:bg-primary/20'
      : 'text-muted-foreground'"
  >
    <slot />
  </IUIMaybeGlass>
</template>
