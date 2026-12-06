<script setup lang="ts">
import { ref } from 'vue'
import type { CSSProperties } from 'vue'

defineProps<{ hidden: boolean; videoStyle?: CSSProperties }>()

const videoEl = ref<HTMLVideoElement | null>(null)

defineExpose({ videoEl })
</script>

<template>
  <video ref="videoEl" class="video-el" :class="{ hidden }" :style="videoStyle" playsinline></video>
</template>
