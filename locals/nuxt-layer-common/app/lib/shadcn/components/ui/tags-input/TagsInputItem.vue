<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { reactiveOmit } from '@vueuse/core'
import { TagsInputItem, type TagsInputItemProps, useForwardProps } from 'reka-ui'
import { cn } from '../../../utils'

const props = defineProps<TagsInputItemProps & { class?: HTMLAttributes['class'] }>()

const delegatedProps = reactiveOmit(props, 'class')

const forwardedProps = useForwardProps(delegatedProps)
</script>

<template>
  <TagsInputItem v-bind="forwardedProps" :class="cn('flex h-6 items-center rounded-sm bg-accent text-accent-foreground data-[state=active]:outline-2 data-[state=active]:outline-solid data-[state=active]:outline-ring data-[state=active]:outline-offset-2', props.class)">
    <slot />
  </TagsInputItem>
</template>
