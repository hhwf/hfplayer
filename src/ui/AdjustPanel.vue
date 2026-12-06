<script setup lang="ts">
import type { VideoAdjust } from '../core/types'

defineProps<{ open: boolean; adjust: VideoAdjust }>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'change', patch: Partial<VideoAdjust>): void
  (e: 'reset'): void
}>()

const fits = [
  { value: 'contain', label: '适应' },
  { value: 'fill', label: '拉伸' },
  { value: 'cover', label: '填充' },
] as const

const sliders = [
  { key: 'brightness', label: '亮度' },
  { key: 'contrast', label: '对比度' },
  { key: 'saturate', label: '饱和度' },
] as const

function onSlider(key: 'brightness' | 'contrast' | 'saturate', event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  emit('change', { [key]: value } as Partial<VideoAdjust>)
}
</script>

<template>
  <div v-if="open" class="adjust-panel" role="dialog" aria-label="画面调整">
    <div class="adjust-head">
      <span class="adjust-title">画面调整</span>
      <button type="button" class="adjust-close" title="关闭" aria-label="关闭" @click="emit('close')">×</button>
    </div>

    <div class="adjust-section">
      <div class="adjust-label">画面比例</div>
      <div class="adjust-seg">
        <button
          v-for="opt in fits"
          :key="opt.value"
          type="button"
          :class="{ on: adjust.fit === opt.value }"
          @click="emit('change', { fit: opt.value })"
        >{{ opt.label }}</button>
      </div>
    </div>

    <div class="adjust-section">
      <div class="adjust-label">旋转与镜像</div>
      <div class="adjust-row">
        <button type="button" class="adjust-mini" @click="emit('change', { rotation: (adjust.rotation + 270) % 360 })">左转 ↺</button>
        <button type="button" class="adjust-mini" @click="emit('change', { rotation: (adjust.rotation + 90) % 360 })">↻ 右转</button>
        <button type="button" class="adjust-mini" :class="{ on: adjust.flip }" @click="emit('change', { flip: !adjust.flip })">镜像</button>
      </div>
    </div>

    <div class="adjust-section">
      <div class="adjust-label">画面色彩</div>
      <div v-for="slider in sliders" :key="slider.key" class="adjust-slider">
        <span class="adjust-slider-label">{{ slider.label }}</span>
        <input
          type="range"
          min="50"
          max="150"
          step="5"
          :value="adjust[slider.key]"
          :aria-label="slider.label"
          @input="onSlider(slider.key, $event)"
        />
        <span class="adjust-slider-value">{{ adjust[slider.key] }}%</span>
      </div>
    </div>

    <div class="adjust-foot">
      <span class="adjust-rotation">旋转 {{ adjust.rotation }}°</span>
      <button type="button" class="adjust-reset" @click="emit('reset')">重置</button>
    </div>
  </div>
</template>
