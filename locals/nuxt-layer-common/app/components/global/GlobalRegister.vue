<script setup lang="ts">
import { toast } from 'vue-sonner'

// Checked once an hour. Open pages keep working on the old version until reloaded, which
// also happens on the way to another page.
const { ts } = useI18n()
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
