<script setup lang="ts">
import type { NuxtError } from '#app'

const { error } = defineProps<{ error: NuxtError }>()

const { ts } = useI18n()
const { baseURL } = useRuntimeConfig().app
const message = computed(() => ts(error.status === 404
  ? 'errorPage.notFound'
  : 'errorPage.failed'))

useHead({
  htmlAttrs: { class: 'font-sans' },
  title: message,
  // Nuxt SEO leaves the site's name out on errors.
  titleTemplate: '%s %separator %siteName',
})
</script>

<template>
  <main class="p-5 flex items-center justify-center min-h-dvh">
    <div class="kit-plate p-8 text-center flex flex-col gap-4 max-w-md w-full items-center">
      <p class="text-7xl text-primary leading-none font-black font-display">
        {{ error.status }}
      </p>
      <h1 class="kit-title">
        {{ message }}
      </h1>
      <!-- With an address, so that it also works before the page is ready. -->
      <Button as="a" :href="baseURL" class="mt-2" @click.exact.prevent="clearError({ redirect: '/' })">
        {{ $t('errorPage.home') }}
      </Button>
    </div>
  </main>
</template>
