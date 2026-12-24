<template>
  <td class="prose-td">
    <slot />
  </td>
</template>

<style scoped>
.prose-td {
  text-align: left;
  padding: 0.5rem 1rem;
}

.prose-td[align='center'] {
  text-align: center;
}

.prose-td[align='right'] {
  text-align: right;
}
</style>
