<script setup>
defineProps({
  title: { type: String, required: false },
  description: { type: String, required: false },
  bg: { type: String, required: false, default: '#1655E4' },
  icon: { type: String, required: false },
  logo: { type: String, required: false },
  image: { type: String, required: false },
  username: { type: String, required: false },
  socials: { type: Array, required: false },
})
</script>

<!-- Drawn without the page's styles, so the theme's colors are repeated here as hex. -->
<template>
  <div
    class="p-20 flex flex-col h-full w-full justify-between relative"
    :style="{ backgroundColor: bg, color: '#FFFFFF' }"
    style="font-family: 'SN Pro', sans-serif;"
  >
    <div
      v-if="image"
      class="opacity-15 h-full w-full inset-0 absolute bg-center"
      :style="{ backgroundImage: `url(${image})` }"
    />

    <div class="flex gap-3 items-center">
      <img v-if="logo" :src="logo" style="height: 72px; width: 72px;">
      <template v-else>
        <div style="height: 56px; width: 56px; border-radius: 14px; background-color: #FFFFFF;" />
        <div style="height: 56px; width: 56px; border-radius: 14px; background-color: #FFFFFF;" />
        <div style="height: 56px; width: 56px; border-radius: 28px; background-color: #FFDF46;" />
      </template>
    </div>

    <div class="flex flex-col gap-6">
      <h1 class="text-8xl font-black flex gap-4" style="display: block; line-clamp: 2; text-overflow: ellipsis; letter-spacing: -0.02em;">
        <Icon v-if="icon" :name="icon" />
        {{ title }}
      </h1>
      <p class="text-3xl max-w-4xl" style="display: block; line-clamp: 3; text-overflow: ellipsis; line-height: 1.4; opacity: 0.85;">
        {{ description }}
      </p>
    </div>

    <div v-if="username || socials?.length" class="text-2xl font-bold flex gap-4 items-center">
      <span v-if="username">{{ username }}</span>
      <Icon v-for="social of socials" :key="social.name" :name="social.icon" class="h-7 w-7" />
    </div>
  </div>
</template>
