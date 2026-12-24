<script setup lang="ts">
import type { ConvexVueContext } from 'convex-vue'

// const theme = useTheme()
const convexVueContext = inject<ConvexVueContext>('convex-vue')

const appConfig = useAppConfig()
const navLinks = computed(() => appConfig.navLinks.filter(link => !link.needsConvex || convexVueContext?.clientRef?.value))
</script>

<template>
  <header class="flex gap-3 h-18 items-center justify-between view-transition-header">
    <NuxtLink to="https://github.com/NamesMT/starter-monorepo" external target="_blank" aria-label="starter-monorepo" class="kit-focus rounded-md flex gap-1 items-center">
      <Logo class="h-12 -ml-3" />
      <span class="text-sm kit-title whitespace-nowrap max-md:hidden">starter-monorepo</span>
    </NuxtLink>

    <div class="flex gap-1 items-center sm:gap-2">
      <nav class="flex gap-1 items-center">
        <!-- Not prefetched on sight: that would load all of chat with every page. -->
        <NuxtLink
          v-for="link of navLinks" :key="link.to"
          :to="link.to" prefetch-on="interaction"
          class="text-sm text-muted-foreground font-semibold px-3 py-2 kit-focus rounded-md transition-colors hover:text-accent-foreground hover:bg-accent"
          exact-active-class="bg-card! text-foreground! elevate-plate"
        >
          {{ $t(link.label) }}
        </NuxtLink>
      </nav>
      <LanguageDropdown />
    </div>
  </header>
</template>
