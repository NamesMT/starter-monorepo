<template>
  <th class="prose-th">
    <slot />
  </th>
</template>

<style scoped>
.prose-th {
  background-color: var(--mdc-muted-50);
  text-align: left;
  font-weight: 600;
  padding: 0.5rem 1rem;
}

.prose-th[align='center'] {
  text-align: center;
}

.prose-th[align='right'] {
  text-align: right;
}
</style>
