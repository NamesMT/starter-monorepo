<script setup lang="ts">
import type { NuxtError } from '#app'

const { error } = defineProps<{
  error: NuxtError<{
    /** The key of a text that says more than the general one. */
    textKey?: string
    /** Offers to try again, by loading this path. */
    retryPath?: string
  }>
}>()

const { ts } = useI18n()
const { baseURL } = useRuntimeConfig().app
const message = computed(() => ts(error.data?.textKey ?? (error.status === 404
  ? 'errorPage.notFound'
  : 'errorPage.failed')))

/** A link would not load the page again when its address, with a hash, is the current one. */
function retry(path: string) {
  history.replaceState(history.state, '', path)
  location.reload()
}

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
      <Button v-if="error.data?.retryPath" class="mt-2" @click="retry(error.data.retryPath)">
        {{ $t('tryAgain') }}
      </Button>
      <!-- Loads the page: the router may still be where it was before the page that failed. -->
      <Button as="a" :href="baseURL" :variant="error.data?.retryPath ? 'outline' : 'default'" :class="{ 'mt-2': !error.data?.retryPath }">
        {{ $t('errorPage.home') }}
      </Button>
    </div>
  </main>
</template>
