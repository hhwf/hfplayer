<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const RATES = [
  { value: 0.5, label: '0.5×' },
  { value: 0.75, label: '0.75×' },
  { value: 1, label: '1.0×' },
  { value: 1.25, label: '1.25×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2.0×' },
]

const MENU_WIDTH = 108

const props = defineProps<{ rate: number }>()
const emit = defineEmits<{
  (e: 'change', value: number): void
  (e: 'openChange', open: boolean): void
}>()

const open = ref(false)
const wrap = ref<HTMLElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const menuStyle = ref<Record<string, string>>({})

const label = computed(
  () =>
    RATES.find((item) => Math.abs(item.value - props.rate) < 0.001)?.label ??
    `${props.rate.toFixed(2)}×`,
)

function isActive(value: number): boolean {
  return Math.abs(value - props.rate) < 0.001
}

function toggle(): void {
  if (open.value) {
    open.value = false
    return
  }
  const rect = wrap.value?.getBoundingClientRect()
  if (rect) {
    const left = Math.max(
      8,
      Math.min(rect.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - 8),
    )
    menuStyle.value = {
      left: `${left}px`,
      bottom: `${window.innerHeight - rect.top + 8}px`,
    }
  }
  open.value = true
}

function choose(value: number): void {
  emit('change', value)
  open.value = false
}

function onOutside(event: PointerEvent): void {
  if (!open.value) return
  const target = event.target as Node | null
  if (!target) return
  if (wrap.value?.contains(target) || menu.value?.contains(target)) return
  open.value = false
}

function onEscape(event: KeyboardEvent): void {
  if (!open.value || event.key !== 'Escape') return
  open.value = false
  event.stopPropagation()
}

watch(open, (value) => emit('openChange', value))

onMounted(() => {
  document.addEventListener('pointerdown', onOutside, true)
  document.addEventListener('keydown', onEscape, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutside, true)
  document.removeEventListener('keydown', onEscape, true)
})
</script>

<template>
  <div ref="wrap" class="rate-wrap">
    <button
      type="button"
      class="rate-btn"
      :class="{ on: open }"
      :aria-label="`播放倍数 ${label}`"
      :title="`播放倍数 ${label}`"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="toggle"
    >
      {{ label }}
    </button>

    <Teleport to="body">
      <div
        v-if="open"
        ref="menu"
        class="rate-menu"
        :style="menuStyle"
        role="listbox"
        aria-label="播放倍数"
      >
        <div class="rate-menu-title">播放倍数</div>
        <button
          v-for="item in RATES"
          :key="item.value"
          type="button"
          class="rate-option"
          :class="{ active: isActive(item.value) }"
          role="option"
          :aria-selected="isActive(item.value)"
          @click="choose(item.value)"
        >
          {{ item.label }}
        </button>
      </div>
    </Teleport>
  </div>
</template>
