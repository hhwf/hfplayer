<script setup lang="ts">
defineProps<{ open: boolean }>()

const emit = defineEmits<{
  (e: 'close'): void
}>()

// 与 App.vue 的 onKeydown 实际分支保持一致，改键位时两处要同步
const groups = [
  {
    title: '播放控制',
    items: [
      { keys: ['Space'], label: '播放 / 暂停' },
      { keys: ['←'], label: '后退 10 秒' },
      { keys: ['→'], label: '前进 10 秒' },
      { keys: ['↑'], label: '音量 +10%' },
      { keys: ['↓'], label: '音量 −10%' },
    ],
  },
  {
    title: '窗口与界面',
    items: [
      { keys: ['F'], label: '切换全屏' },
      { keys: ['L'], label: '展开 / 收起播放列表' },
      { keys: ['?'], label: '显示 / 隐藏本面板' },
      { keys: ['Esc'], label: '依次关闭面板 / 提示 / 退出全屏 / 取消拖拽' },
    ],
  },
]
</script>

<template>
  <div v-if="open" class="shortcut-overlay" @click.self="emit('close')">
    <div class="shortcut-card" role="dialog" aria-modal="true" aria-label="快捷键">
      <div class="shortcut-head">
        <span class="shortcut-title">快捷键</span>
        <button type="button" class="shortcut-close" title="关闭" aria-label="关闭" @click="emit('close')">×</button>
      </div>
      <div class="shortcut-body">
        <div v-for="group in groups" :key="group.title" class="shortcut-group">
          <div class="shortcut-group-title">{{ group.title }}</div>
          <div v-for="row in group.items" :key="row.label" class="shortcut-row">
            <span class="shortcut-keys">
              <kbd v-for="key in row.keys" :key="key" class="shortcut-key">{{ key }}</kbd>
            </span>
            <span class="shortcut-label">{{ row.label }}</span>
          </div>
        </div>
      </div>
      <div class="shortcut-foot">点击空白处或按 ESC 关闭 · 一期快捷键不含修饰键</div>
    </div>
  </div>
</template>
