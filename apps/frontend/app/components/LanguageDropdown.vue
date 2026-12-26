<script setup lang="ts">
const { locale } = useI18nLocale()
const { getLocales, switchLocale } = useI18n()
const locales = getLocales()
</script>

<template>
  <DropdownMenu :modal="true">
    <DropdownMenuTrigger as-child>
      <Button
        class="uppercase"
        variant="ghost" size="icon"
        :aria-label="`${$ts('language')}: ${locale?.substring(0, 2)}`"
      >
        {{ locale?.substring(0, 2) }}
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <DropdownMenuItem
        v-for="l of locales" :key="l.code"
        @click="switchLocale(l.code)"
      >
        {{ l.displayName }}
        <DropdownMenuShortcut>{{ l.code }}</DropdownMenuShortcut>
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
</template>
