<script setup lang="ts">
import { toast } from 'vue-sonner'

const { ts } = useI18n()

// The backend sends people back like this when they cancelled, or sign-in could not finish.
const route = useRoute()
const router = useRouter()
// Once the page is ready: toasts from before `Sonner` is mounted are lost.
onNuxtReady(() => {
  if (route.query.signIn !== 'failed')
    return
  router.replace({
    query: { ...route.query, signIn: undefined },
    hash: route.hash,
  })

  // Texts are read when shown, as the saved language may still be loading.
  toast.error(() => ts('signInFailed'), {
    id: 'sign-in-failed',
    duration: Infinity,
    closeButton: true,
    action: {
      get label() { return ts('tryAgain') },
      onClick: () => navigateTo(getSignInUrl(), { external: true }),
    },
  })
})

// Checked once an hour. Open pages keep working on the old version until reloaded, which
// also happens on the way to another page.
const { onAppOutdated } = useSkewProtection()
let shownId: string | undefined
onAppOutdated((manifest) => {
  // Other tabs report the same version again.
  if (manifest?.id === shownId)
    return
  shownId = manifest?.id

  toast.info(ts('update.available'), {
    id: 'app-outdated',
    duration: Infinity,
    closeButton: true,
    action: {
      label: ts('update.reload'),
      onClick: () => reloadNuxtApp({ force: true }),
    },
  })
})
</script>

<template>
  <!-- Register global Shadcn components -->
  <div>
    <ClientOnly>
      <Sonner />
    </ClientOnly>
  </div>

  <!-- Liquid glass SVG filter -->
  <svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" style="position:absolute; overflow:hidden">
    <defs>
      <filter id="glass-distortion" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.008 0.008" numOctaves="2" seed="92" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="2" result="blurred" />
        <feDisplacementMap in="SourceGraphic" in2="blurred" scale="66" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </defs>
  </svg>
</template>
