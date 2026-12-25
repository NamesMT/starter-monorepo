<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'

const siteConfig = useSiteConfig()

// Only crawlers read it, and in dev it throws in the browser on pages with `ssr: false`.
if (import.meta.server) {
  defineOgImage('Frame.takumi', {
    title: siteConfig.name,
    description: siteConfig.description,
  })
}

/**
 * Must be a stable reference, not an inline arrow.
 *
 * `NuxtPage` watches `props.pageKey` and fires `page:loading:start` whenever its identity
 * changes. An inline arrow gets a fresh identity every time this slot is re-invoked (which
 * happens on any layout re-render), and the matching `page:loading:end` only fires once per
 * real navigation - so `NuxtLoadingIndicator` would appear and then stay stuck.
 */
function pageKey(route: RouteLocationNormalizedLoaded) {
  return route.name as string
}
</script>

<template>
  <GlobalProvider>
    <NuxtLayout>
      <NuxtPage :page-key="pageKey" />
    </NuxtLayout>
  </GlobalProvider>
</template>
