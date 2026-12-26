<script setup lang="ts">
const siteConfig = useSiteConfig()

// Only crawlers read it, and in dev it throws in the browser on pages with `ssr: false`.
if (import.meta.server) {
  defineOgImage('Frame.takumi', {
    title: siteConfig.name,
    description: siteConfig.description,
  })
}
</script>

<template>
  <GlobalProvider>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
  </GlobalProvider>
</template>
