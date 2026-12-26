<script setup lang="ts">
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/alert-dialog'
import { Button } from '#layers/nuxt-layer-common/app/lib/shadcn/components/ui/button'

const emit = defineEmits<{
  answer: [answer: 'remove' | 'keep' | 'cancel']
}>()
</script>

<template>
  <AlertDialog default-open @update:open="$event || emit('answer', 'cancel')">
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{{ $t('chat.keys.signOut.title') }}</AlertDialogTitle>
        <AlertDialogDescription>{{ $t('chat.keys.signOut.description') }}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>{{ $t('cancel') }}</AlertDialogCancel>
        <Button variant="outline" @click="emit('answer', 'keep')">
          {{ $t('chat.keys.signOut.keep') }}
        </Button>
        <Button @click="emit('answer', 'remove')">
          {{ $t('chat.keys.signOut.remove') }}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
</template>
