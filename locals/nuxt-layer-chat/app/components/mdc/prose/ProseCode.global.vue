<template>
  <code class="prose-inline-code">
    <slot />
  </code>
</template>

<style scoped>
.prose-inline-code {
  font-size: 0.875em;
  font-weight: 500;
  color: var(--mdc-inline-code);
  position: relative;
  border-radius: 6px;
  background-color: var(--mdc-muted);
  padding: 2px 6px;
  font-family: var(--mdc-code-family);
}

a .prose-inline-code {
  border: 1px dashed var(--mdc-muted-foreground);
}

a .prose-inline-code:hover {
  color: var(--mdc-active-link);
}
</style>
