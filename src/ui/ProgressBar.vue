<script setup lang="ts">
import { computed, ref } from 'vue'
import { formatTime } from '../core/types'

const props = defineProps<{
  positionMs: number
  durationMs: number
  bufferedMs: number
  thumbnailUrl: string | null
}>()

const emit = defineEmits<{
  (e: 'seek', positionMs: number): void
  (e: 'hover', positionMs: number | null): void
}>()

const dragging = ref(false)
const hovering = ref(false)
const hoverRatio = ref(0)

function percent(numerator: number): string {
  if (props.durationMs <= 0) return '0%'
  return `${Math.min(100, Math.max(0, (numerator / props.durationMs) * 100)).toFixed(2)}%`
}

const playedPercent = computed(() => percent(props.positionMs))
const bufferedPercent = computed(() => percent(props.bufferedMs))
const tipLeft = computed(() => `${Math.min(100, Math.max(0, hoverRatio.value * 100)).toFixed(2)}%`)
const previewLeft = computed(() => `${Math.min(92, Math.max(8, hoverRatio.value * 100)).toFixed(2)}%`)
const tipText = computed(() => formatTime(hoverRatio.value * props.durationMs))

function emitHover(): void {
  emit('hover', hoverRatio.value * props.durationMs)
}

function ratio(event: PointerEvent, element: HTMLElement): number {
  const rect = element.getBoundingClientRect()
  if (rect.width <= 0) return 0
  return Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
}

function onPointerDown(event: PointerEvent): void {
  const element = event.currentTarget as HTMLElement
  element.setPointerCapture(event.pointerId)
  dragging.value = true
  hovering.value = true
  hoverRatio.value = ratio(event, element)
  emit('seek', hoverRatio.value * props.durationMs)
}

function onPointerMove(event: PointerEvent): void {
  const element = event.currentTarget as HTMLElement
  hoverRatio.value = ratio(event, element)
  emitHover()
  if (dragging.value) emit('seek', hoverRatio.value * props.durationMs)
}

function onPointerUp(): void {
  dragging.value = false
}
</script>

<template>
  <div
    class="progress-wrap"
    :class="{ hovering }"
    title="进度条"
    @pointerenter="hovering = true"
    @pointerleave="hovering = dragging; emit('hover', null)"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div class="track">
      <div class="buffered" :style="{ width: bufferedPercent }"></div>
      <div class="played" :style="{ width: playedPercent }"></div>
      <div class="thumb" :style="{ left: playedPercent }"></div>
    </div>
    <div v-if="hovering && thumbnailUrl" class="thumb-preview" :style="{ left: previewLeft }">
      <img :src="thumbnailUrl" alt="" />
      <span>{{ tipText }}</span>
    </div>
    <div v-else class="time-tip" :style="{ left: tipLeft }">{{ tipText }}</div>
  </div>
</template>
