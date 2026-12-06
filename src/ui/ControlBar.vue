<script setup lang="ts">
import { computed } from 'vue'
import type { PlaybackSnapshot, PlayMode } from '../core/types'
import { formatTime } from '../core/types'
import ProgressBar from './ProgressBar.vue'
import RateSelector from './RateSelector.vue'

const props = defineProps<{
  snapshot: PlaybackSnapshot
  hasMedia: boolean
  hidden: boolean
  bufferedMs: number
  thumbnailUrl: string | null
  pipActive: boolean
  pipSupported: boolean
  resolution: { width: number; height: number } | null
  mode: PlayMode
  adjustActive: boolean
}>()

const emit = defineEmits<{
  (e: 'togglePlay'): void
  (e: 'stop'): void
  (e: 'skip', seconds: number): void
  (e: 'seek', positionMs: number): void
  (e: 'setVolume', value: number): void
  (e: 'toggleMute'): void
  (e: 'toggleQueue'): void
  (e: 'toggleFullscreen'): void
  (e: 'setRate', value: number): void
  (e: 'rateOpen', open: boolean): void
  (e: 'hoverProgress', positionMs: number | null): void
  (e: 'togglePip'): void
  (e: 'toggleShortcuts'): void
  (e: 'cycleMode'): void
  (e: 'toggleAdjust'): void
  (e: 'hover', inside: boolean): void
}>()

const MODE_LABEL: Record<PlayMode, string> = {
  sequence: '顺序播放',
  'repeat-one': '单文件循环',
  'repeat-all': '列表循环',
  shuffle: '随机播放',
}

const isPlaying = computed(() => props.snapshot.state === 'playing')
const modeLabel = computed(() => MODE_LABEL[props.mode])
const volumePercent = computed(() =>
  `${Math.round((props.snapshot.muted ? 0 : props.snapshot.volume) * 100)}%`,
)
const resolutionTier = computed(() => {
  const r = props.resolution
  if (!r) return ''
  const h = r.height
  if (h >= 2160) return '4K'
  if (h >= 1440) return '2K'
  if (h >= 1080) return '1080P'
  if (h >= 720) return '720P'
  if (h >= 480) return '480P'
  return `${h}P`
})

function onVolumeClick(event: MouseEvent): void {
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  if (rect.width <= 0) return
  emit('setVolume', Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)))
}
</script>

<template>
  <div
    class="controls"
    :class="{ hidden }"
    @pointerenter="emit('hover', true)"
    @pointerleave="emit('hover', false)"
  >
    <ProgressBar
      :position-ms="snapshot.positionMs"
      :duration-ms="snapshot.durationMs"
      :buffered-ms="bufferedMs"
      :thumbnail-url="thumbnailUrl"
      @seek="(ms: number) => emit('seek', ms)"
      @hover="(ms: number | null) => emit('hoverProgress', ms)"
    />

    <div class="btn-row">
      <div class="group">
        <button
          type="button"
          class="icon-btn"
          :disabled="!hasMedia"
          :aria-label="isPlaying ? '暂停' : '播放'"
          :title="isPlaying ? '暂停' : '播放'"
          @click="emit('togglePlay')"
        >
          <svg v-if="isPlaying" viewBox="0 0 24 24">
            <rect x="6" y="4" width="3.5" height="16" rx="1" fill="currentColor" />
            <rect x="14.5" y="4" width="3.5" height="16" rx="1" fill="currentColor" />
          </svg>
          <svg v-else viewBox="0 0 24 24">
            <polygon points="7,4 20,12 7,20" fill="currentColor" />
          </svg>
        </button>

        <button
          type="button"
          class="icon-btn"
          :disabled="!hasMedia"
          aria-label="停止"
          title="停止"
          @click="emit('stop')"
        >
          <svg viewBox="0 0 24 24">
            <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" />
          </svg>
        </button>

        <button type="button" class="skip" :disabled="!hasMedia" title="后退 10 秒" @click="emit('skip', -10)">−10s</button>
        <button type="button" class="skip" :disabled="!hasMedia" title="前进 10 秒" @click="emit('skip', 10)">+10s</button>

        <button
          type="button"
          class="icon-btn"
          :aria-label="snapshot.muted ? '取消静音' : '静音'"
          :title="snapshot.muted ? '取消静音' : '静音'"
          @click="emit('toggleMute')"
        >
          <svg viewBox="0 0 24 24">
            <polygon points="3,9 7,9 12,5 12,19 7,15 3,15" fill="currentColor" />
            <g
              v-if="snapshot.muted"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            >
              <line x1="16" y1="9" x2="22" y2="15" />
              <line x1="22" y1="9" x2="16" y2="15" />
            </g>
          </svg>
        </button>

        <div class="volume" title="音量" @click="onVolumeClick">
          <i :style="{ width: volumePercent }"></i>
        </div>

        <span class="time">{{ formatTime(snapshot.positionMs) }} / {{ formatTime(snapshot.durationMs) }}</span>
      </div>

      <div class="spacer"></div>

      <span
        v-if="resolution"
        class="resolution"
        :title="`源分辨率 ${resolution.width} × ${resolution.height}`"
      >{{ resolution.width }} × {{ resolution.height }}<span v-if="resolutionTier" class="res-tier"> · {{ resolutionTier }}</span></span>
      <div class="group">
        <button type="button" class="icon-btn" :title="modeLabel" :aria-label="modeLabel" @click="emit('cycleMode')">
          <svg v-if="mode === 'sequence'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <line x1="3" y1="6" x2="14" y2="6" />
            <line x1="3" y1="12" x2="14" y2="12" />
            <line x1="3" y1="18" x2="14" y2="18" />
            <polyline points="16,9 20,12 16,15" />
          </svg>
          <svg v-else-if="mode === 'repeat-one'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 3l3 3-3 3" />
            <path d="M4 12V9a3 3 0 0 1 3-3h13" />
            <path d="M7 21l-3-3 3-3" />
            <path d="M20 12v3a3 3 0 0 1-3 3H4" />
            <text x="12" y="15.5" font-size="10" text-anchor="middle" fill="currentColor" stroke="none">1</text>
          </svg>
          <svg v-else-if="mode === 'repeat-all'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M17 3l3 3-3 3" />
            <path d="M4 12V9a3 3 0 0 1 3-3h13" />
            <path d="M7 21l-3-3 3-3" />
            <path d="M20 12v3a3 3 0 0 1-3 3H4" />
          </svg>
          <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 7h4c4 0 6 10 10 10h4" />
            <polyline points="18,14 21,17 18,20" />
            <path d="M3 17h4c2 0 3.5-2.5 4.5-5" />
            <path d="M15 9c1-1.3 2-2 3-2h3" />
            <polyline points="18,4 21,7 18,10" />
          </svg>
        </button>
        <RateSelector
          :rate="snapshot.rate"
          @change="(v: number) => emit('setRate', v)"
          @open-change="(v: boolean) => emit('rateOpen', v)"
        />
        <button type="button" class="icon-btn" aria-label="播放列表" title="播放列表" @click="emit('toggleQueue')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <line x1="3" y1="6" x2="15" y2="6" />
            <line x1="3" y1="12" x2="15" y2="12" />
            <line x1="3" y1="18" x2="15" y2="18" />
            <polygon points="17,9 22,12 17,15" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <button type="button" class="icon-btn" :class="{ on: pipActive }" :disabled="!hasMedia || !pipSupported" :aria-label="pipActive ? '退出画中画' : '画中画'" :title="pipActive ? '退出画中画' : '画中画'" @click="emit('togglePip')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <rect x="3" y="5" width="18" height="14" rx="2" />
            <rect x="12" y="11" width="7" height="6" rx="1" fill="currentColor" stroke="none" />
          </svg>
        </button>
        <button type="button" class="icon-btn" aria-label="全屏" title="全屏" @click="emit('toggleFullscreen')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3,9 3,3 9,3" />
            <polyline points="15,3 21,3 21,9" />
            <polyline points="21,15 21,21 15,21" />
            <polyline points="9,21 3,21 3,15" />
          </svg>
        </button>
        <button type="button" class="icon-btn" :class="{ on: adjustActive }" :disabled="!hasMedia" aria-label="画面调整" title="画面调整" @click="emit('toggleAdjust')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <line x1="4" y1="7" x2="20" y2="7" />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
            <circle cx="9" cy="7" r="2.2" fill="var(--color-bg-app)" />
            <circle cx="15" cy="12" r="2.2" fill="var(--color-bg-app)" />
            <circle cx="10" cy="17" r="2.2" fill="var(--color-bg-app)" />
          </svg>
        </button>
        <button type="button" class="icon-btn" aria-label="快捷键" title="快捷键（?）" @click="emit('toggleShortcuts')">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="2" y="5" width="20" height="14" rx="2" />
            <path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M7 13h10" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>
