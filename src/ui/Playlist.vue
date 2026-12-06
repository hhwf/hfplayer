<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PlaylistItem } from '../core/types'
import { formatTime } from '../core/types'

const props = defineProps<{
  items: PlaylistItem[]
  activeId: string | null
  durations: Record<string, number>
  posters: Record<string, string>
  open: boolean
  pickingFiles: boolean
}>()

const emit = defineEmits<{
  (e: 'select', id: string): void
  (e: 'remove', id: string): void
  (e: 'pick'): void
  (e: 'pickFolder'): void
  (e: 'clear'): void
  (e: 'close'): void
  // 用 id 而不是索引，搜索过滤后拖拽依然能对应到原列表
  (e: 'reorder', fromId: string, beforeId: string | null): void
}>()

const query = ref('')
const draggingIndex = ref<number | null>(null)
const dropTarget = ref<number | null>(null)

const visibleItems = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.items
  return props.items.filter((item) => item.name.toLowerCase().includes(q))
})

function durationLabel(item: PlaylistItem): string {
  const ms = props.durations[item.id]
  return ms && ms > 0 ? formatTime(ms) : '--:--'
}

function originalIndex(id: string): number {
  return props.items.findIndex((item) => item.id === id) + 1
}

function onDragStart(index: number, event: DragEvent): void {
  draggingIndex.value = index
  dropTarget.value = index
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', String(index))
  }
}

function onItemDragOver(index: number, event: DragEvent): void {
  if (draggingIndex.value === null) return
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
  const rect = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const after = event.clientY > rect.top + rect.height / 2
  dropTarget.value = index + (after ? 1 : 0)
}

function onListDragOver(event: DragEvent): void {
  if (draggingIndex.value === null) return
  event.preventDefault()
  // 悬停在某一项上时由 onItemDragOver 计算上下半区，这里只处理列表空白区
  if ((event.target as HTMLElement).closest('.pl-item')) return
  dropTarget.value = visibleItems.value.length
}

function onDrop(event: DragEvent): void {
  event.preventDefault()
  const fromIndex = draggingIndex.value
  const target = dropTarget.value
  if (fromIndex !== null && target !== null) {
    const fromId = visibleItems.value[fromIndex]?.id
    const beforeId = visibleItems.value[target]?.id ?? null
    if (fromId) emit('reorder', fromId, beforeId)
  }
  draggingIndex.value = null
  dropTarget.value = null
}

function onDragEnd(): void {
  draggingIndex.value = null
  dropTarget.value = null
}
</script>

<template>
  <aside class="sidebar" :class="{ open }">
    <div class="pl-head">
      <div class="pl-heading">
        <span class="pl-title">播放列表</span>
        <span class="pl-count">{{ items.length }} 个文件</span>
      </div>
      <div class="pl-actions">
        <button
          type="button"
          class="pl-icon-btn"
          title="添加文件"
          aria-label="添加文件"
          :disabled="pickingFiles"
          @click="emit('pick')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
        <button
          type="button"
          class="pl-icon-btn"
          title="添加文件夹"
          aria-label="添加文件夹"
          :disabled="pickingFiles"
          @click="emit('pickFolder')"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
            <line x1="12" y1="11" x2="12" y2="17" />
            <line x1="9" y1="14" x2="15" y2="14" />
          </svg>
        </button>
        <button type="button" class="pl-close" title="收起播放列表" aria-label="收起播放列表" @click="emit('close')">×</button>
      </div>
    </div>

    <div v-if="items.length" class="pl-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
        <circle cx="11" cy="11" r="6" />
        <line x1="16" y1="16" x2="20" y2="20" />
      </svg>
      <input v-model="query" type="search" placeholder="搜索播放列表" aria-label="搜索播放列表" />
      <button v-if="query" type="button" class="pl-search-clear" title="清除" aria-label="清除搜索" @click="query = ''">×</button>
    </div>

    <div
      class="pl-list"
      @dragover.stop.prevent="onListDragOver"
      @drop.stop.prevent="onDrop"
      @dragend.stop="onDragEnd"
    >
      <div
        v-for="(item, index) in visibleItems"
        :key="item.id"
        class="pl-item"
        :class="{
          active: item.id === activeId,
          dragging: draggingIndex === index,
          'drop-before': dropTarget === index && draggingIndex !== null,
        }"
        draggable="true"
        title="拖动可调整顺序"
        @click="emit('select', item.id)"
        @dragstart="onDragStart(index, $event)"
        @dragover.stop.prevent="onItemDragOver(index, $event)"
        @drop.stop.prevent="onDrop"
        @dragend.stop="onDragEnd"
      >
        <span class="pl-thumb">
          <img v-if="posters[item.filePath]" :src="posters[item.filePath]" alt="" draggable="false" />
          <svg v-else class="pl-thumb-fallback" viewBox="0 0 24 24" fill="currentColor">
            <polygon points="8,5 19,12 8,19" />
          </svg>
          <span class="pl-idx">{{ originalIndex(item.id) }}</span>
        </span>
        <span class="pl-name" :title="item.name">{{ item.name }}</span>
        <span class="pl-dur">{{ durationLabel(item) }}</span>
        <button
          type="button"
          class="pl-remove"
          title="从列表移除"
          aria-label="从列表移除"
          @click.stop="emit('remove', item.id)"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="18" y1="6" x2="6" y2="18" />
          </svg>
        </button>
      </div>
      <div v-if="dropTarget === visibleItems.length && draggingIndex !== null" class="pl-drop-end"></div>
      <div v-if="items.length && !visibleItems.length" class="pl-no-match">没有匹配的文件</div>
      <div v-if="!items.length" class="queue-empty">
        <span class="queue-empty-mark">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </span>
        <span class="queue-empty-title">还没有视频</span>
        <span class="queue-empty-sub">拖入文件，或点击下方添加</span>
        <button type="button" class="queue-empty-btn" :disabled="pickingFiles" @click="emit('pick')">添加文件</button>
      </div>
    </div>

    <div class="pl-foot">
      <button type="button" class="pl-clear" :disabled="!items.length" @click="emit('clear')">清空列表</button>
    </div>
  </aside>
</template>
