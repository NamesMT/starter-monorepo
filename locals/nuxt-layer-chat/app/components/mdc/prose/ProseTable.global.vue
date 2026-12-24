<template>
  <div class="table-wrapper">
    <table class="prose-table">
      <slot />
    </table>
  </div>
</template>

<style scoped>
.table-wrapper {
  width: 100%;
  overflow-y: auto;
  margin: 1em 0;
  border: 1px solid var(--mdc-border);
  border-radius: 10px;
}

.prose-table {
  width: 100%;
  margin: 0;
  border-spacing: 0;
  text-indent: 0;
  border-color: inherit;
  border-collapse: collapse;
}
</style>
