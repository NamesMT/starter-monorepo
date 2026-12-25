<script setup lang="ts">
const route = useRoute()
const { ts } = useI18n()

const title = computed(() => route.meta.title
  ? ts(route.meta.title as string)
  : undefined)

useHead(() => ({
  htmlAttrs: { class: 'font-sans' },
  title: title.value,
}))

const windowsScroll = useWindowScroll()
useEventListener('resize', () => { windowsScroll.measure() })
watch(() => route.name, () => { windowsScroll.measure() })
</script>

<template>
  <div class="px-5 flex flex-col w-full min-h-dvh lg:px-10">
    <a href="#app-body" class="text-sm kit-plate font-semibold p-3 kit-focus left-5 top-3 fixed z-30 not-focus:sr-only">
      {{ $t('skipToContent') }}
    </a>
    <div
      class="pl-5 pr-[calc(1.25rem_+_var(--scrollbar-width,0px))] bg-background transition-top inset-x-0 fixed z-20 lg:pl-10 lg:pr-[calc(2.5rem_+_var(--scrollbar-width,0px))]"
      :class="windowsScroll.arrivedState.top ? 'top-0' : '-top-20 has-[:focus-visible]:top-0'"
    >
      <DefaultHeader class="mx-auto max-w-6xl" />
    </div>

    <main id="app-body" tabindex="-1" class="mx-auto pt-24 outline-none flex grow max-w-6xl w-full">
      <slot />
    </main>

    <DefaultFooter class="mx-auto max-w-6xl w-full" />
  </div>
</template>
