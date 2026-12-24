<script lang="ts" setup>
import type { ToasterProps } from 'vue-sonner'
import { reactiveOmit } from '@vueuse/core'
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon, XIcon } from '@lucide/vue'
import { Toaster as Sonner } from 'vue-sonner'
import 'vue-sonner/style.css'

const props = defineProps<ToasterProps>()
const delegatedProps = reactiveOmit(props, 'toastOptions')
</script>

<template>
  <Sonner
    class="[--normal-bg:var(--popover)]! [--normal-border:var(--border)]! [--normal-text:var(--popover-foreground)]!"
    :toast-options="{
      classes: {
        toast: 'font-sans! rounded-lg! elevate-float!',
        title: 'font-semibold!',
        description: 'text-muted-foreground!',
        actionButton: 'bg-primary! text-primary-foreground! rounded-sm! h-7! px-3! font-semibold!',
        cancelButton: 'bg-muted! text-muted-foreground! rounded-sm! h-7! px-3!',
      },
    }"
    v-bind="delegatedProps"
  >
    <template #success-icon>
      <CircleCheckIcon class="text-success size-4" />
    </template>
    <template #info-icon>
      <InfoIcon class="text-primary size-4" />
    </template>
    <template #warning-icon>
      <TriangleAlertIcon class="text-warning size-4" />
    </template>
    <template #error-icon>
      <OctagonXIcon class="text-destructive size-4" />
    </template>
    <template #loading-icon>
      <div>
        <Loader2Icon class="size-4 animate-spin" />
      </div>
    </template>
    <template #close-icon>
      <XIcon class="size-4" />
    </template>
  </Sonner>
</template>
