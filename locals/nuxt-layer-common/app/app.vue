<script setup lang="ts">
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { defaultLocaleCode } from '@local/locales/src/index'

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

const { locale, localeCookie, isValidLocale } = useI18nLocale()
const { getLocales, switchLocale } = useI18n()

// Nuxt SEO sets the first language and never updates it. Of merged attributes, the last and lowest
// priority wins, so this must be `low` too.
useHead({
  htmlAttrs: {
    lang: () => getLocales().find(({ code }) => code === locale.value)?.iso,
  },
}, { tagPriority: 'low' })

// Pages are prerendered in the default language. Visitors who chose another one would see it for a
// moment, so for them the page stays hidden until the switch below, at most 3 seconds. Only by its
// opacity: `visibility` would keep a field from taking the focus.
if (import.meta.server) {
  useHead({
    script: [
      {
        tagPriority: 'critical',
        innerHTML: `if(/(?:^|; )user-locale=(?!${defaultLocaleCode}(?:;|$))/.test(document.cookie)){const c=document.documentElement.classList;c.add('locale-pending');setTimeout(()=>c.remove('locale-pending'),3000)}`,
      },
    ],
    style: ['.locale-pending #__nuxt{opacity:0}'],
  })
}

async function useSavedLocale() {
  const savedLocale = localeCookie.value
  // A navigation cancels the switch, such as Nuxt's own one to an address with a query or a hash.
  for (let tries = 0; tries < 3 && isValidLocale(savedLocale) && savedLocale !== locale.value; tries++)
    await switchLocale(savedLocale!).catch(console.error)

  document.documentElement.classList.remove('locale-pending')
}

// Not `onMounted`: parts of the page may still be hydrating then, and must find the same texts.
if (import.meta.client)
  useNuxtApp().hooks.hookOnce('app:suspense:resolve', () => void useSavedLocale())
</script>

<template>
  <GlobalProvider>
    <NuxtLayout>
      <NuxtPage :page-key="pageKey" />
    </NuxtLayout>
  </GlobalProvider>
</template>
