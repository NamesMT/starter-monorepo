<template>
  <blockquote class="prose-blockquote">
    <slot />
  </blockquote>
</template>

<style scoped>
.prose-blockquote {
  border-left: 4px solid var(--secondary);
  padding-left: 1em;
  margin: 1em 0;
  overflow-x: auto;
}

.prose-blockquote > :deep(:first-child) {
  margin-top: 0;
}

.prose-blockquote > :deep(:last-child) {
  margin-bottom: 0;
}
</style>
