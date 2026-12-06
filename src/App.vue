<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { CSSProperties } from 'vue'
import type {
  PlaybackController,
  PlaybackEvent,
  PlaybackSnapshot,
  PlaylistItem,
  PlayMode,
  VideoAdjust,
} from './core/types'
import { emptySnapshot, formatTime } from './core/types'
import { DefaultPlaybackController } from './core/controller'
import { createKernel } from './core/kernel'
import VideoStage from './ui/VideoStage.vue'
import Playlist from './ui/Playlist.vue'
import ControlBar from './ui/ControlBar.vue'
import ShortcutPanel from './ui/ShortcutPanel.vue'
import AdjustPanel from './ui/AdjustPanel.vue'

const VIDEO_EXT = [
  'mp4', 'm4v', 'webm', 'ogv', 'mov',
  'mkv', 'avi', 'ts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', '3gp',
]
const QUEUE_KEY = 'hfplay.queue.v1'
const ACTIVE_KEY = 'hfplay.active.v1'
const POS_PREFIX = 'hfplay.pos.'
const RATE_KEY = 'hfplay.rate.v1'
const MODE_KEY = 'hfplay.mode.v1'
const ADJUST_KEY = 'hfplay.adjust.v1'
const IDLE_MS = 3000
const RESUME_THRESHOLD_MS = 5000

const DEFAULT_ADJUST: VideoAdjust = {
  fit: 'contain',
  rotation: 0,
  flip: false,
  brightness: 100,
  contrast: 100,
  saturate: 100,
}
const PLAY_MODES: PlayMode[] = ['sequence', 'repeat-one', 'repeat-all', 'shuffle']
const MODE_LABEL: Record<PlayMode, string> = {
  sequence: '顺序播放',
  'repeat-one': '单文件循环',
  'repeat-all': '列表循环',
  shuffle: '随机播放',
}

const items = ref<PlaylistItem[]>([])
const activeId = ref<string | null>(null)
const snapshot = ref<PlaybackSnapshot>(emptySnapshot())
const durations = ref<Record<string, number>>({})
const posters = ref<Record<string, string>>({})
const bufferedMs = ref(0)
const dragging = ref(false)
const fullscreen = ref(false)
const queueOpen = ref(false)
const shortcutsOpen = ref(false)
const adjustOpen = ref(false)
const resumePrompt = ref<{ positionMs: number } | null>(null)
const mode = ref<PlayMode>('sequence')
const videoAdjust = ref<VideoAdjust>({ ...DEFAULT_ADJUST })
const stageSize = ref({ w: 0, h: 0 })
const controlsHidden = ref(false)
const pointerInControls = ref(false)
const rateMenuOpen = ref(false)
const toastText = ref('')
const toastVisible = ref(false)
const toastKind = ref<'error' | 'success'>('error')
const pickingFiles = ref(false)
const thumbnailUrl = ref<string | null>(null)
const resolution = ref<{ width: number; height: number } | null>(null)
const pipActive = ref(false)
const pipSupported = ref(document.pictureInPictureEnabled)

const stage = ref<InstanceType<typeof VideoStage> | null>(null)
const stageArea = ref<HTMLElement | null>(null)
const controller = shallowRef<PlaybackController | null>(null)

const kind = window.hfplay.platformKind

let unsubscribe: (() => void) | null = null
let unsubscribeOpenFiles: (() => void) | null = null
let resizeObserver: ResizeObserver | null = null
let openToken = 0
const transcodedIds = new Set<string>()
let toastTimer: ReturnType<typeof setTimeout> | null = null
let positionTimer: ReturnType<typeof setInterval> | null = null
let idleTimer: ReturnType<typeof setTimeout> | null = null
let thumbTimer: ReturnType<typeof setTimeout> | null = null
let thumbToken = 0
const pendingPosters = new Set<string>()
let videoElement: HTMLVideoElement | null = null

const activeItem = computed(() => items.value.find((item) => item.id === activeId.value) ?? null)
const activeIndex = computed(() => items.value.findIndex((item) => item.id === activeId.value))
const fileName = computed(() => activeItem.value?.name ?? '')
const hasMedia = computed(() => activeItem.value !== null)
const adjustDirty = computed(() => {
  const a = videoAdjust.value
  const d = DEFAULT_ADJUST
  return (
    a.fit !== d.fit ||
    a.rotation !== d.rotation ||
    a.flip !== d.flip ||
    a.brightness !== d.brightness ||
    a.contrast !== d.contrast ||
    a.saturate !== d.saturate
  )
})
const adjustActive = computed(() => adjustOpen.value || adjustDirty.value)

// 画面调整只改 video 元素的 CSS，不进入 PlaybackController 契约。
// 旋转 90/270 度时用容器宽高比补偿缩放，避免画面被裁掉。
const videoStyle = computed<CSSProperties>(() => {
  const a = videoAdjust.value
  const { w, h } = stageSize.value
  const rotated = a.rotation % 180 !== 0
  const scale = rotated && w > 0 && h > 0 ? Math.min(w / h, h / w) : 1
  return {
    objectFit: a.fit,
    transform: `rotate(${a.rotation}deg) scale(${scale}) scaleX(${a.flip ? -1 : 1})`,
    filter: `brightness(${a.brightness}%) contrast(${a.contrast}%) saturate(${a.saturate}%)`,
  }
})

function baseName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() || filePath
}

function isVideo(filePath: string): boolean {
  return VIDEO_EXT.includes(filePath.split('.').pop()?.toLowerCase() ?? '')
}

function makeItem(filePath: string): PlaylistItem {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    filePath,
    name: baseName(filePath),
  }
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function persist(): void {
  localStorage.setItem(QUEUE_KEY, JSON.stringify(items.value))
  localStorage.setItem(ACTIVE_KEY, activeId.value ?? '')
}

function restore(): void {
  items.value = readJson<PlaylistItem[]>(QUEUE_KEY, [])
  const savedId = localStorage.getItem(ACTIVE_KEY)
  activeId.value = savedId && items.value.some((item) => item.id === savedId) ? savedId : null
  const savedMode = localStorage.getItem(MODE_KEY) as PlayMode | null
  mode.value = savedMode && PLAY_MODES.includes(savedMode) ? savedMode : 'sequence'
  videoAdjust.value = { ...DEFAULT_ADJUST, ...readJson<Partial<VideoAdjust>>(ADJUST_KEY, {}) }
  void ensurePosters(items.value.map((item) => item.filePath))
}

function clearPosition(filePath: string): void {
  localStorage.removeItem(`${POS_PREFIX}${filePath}`)
}

async function ensurePosters(paths: string[]): Promise<void> {
  // 导入整个文件夹时文件可能很多，封面只抽前 40 个，避免长时间占用 ffmpeg
  const queue = paths.filter((p) => !posters.value[p] && !pendingPosters.has(p)).slice(0, 40)
  if (!queue.length) return
  const worker = async (): Promise<void> => {
    while (queue.length) {
      const filePath = queue.shift()
      if (!filePath) return
      pendingPosters.add(filePath)
      try {
        const url = await window.hfplay.getThumbnail(filePath, 1000)
        posters.value = { ...posters.value, [filePath]: url }
      } catch {
        // 抽帧失败时列表显示占位封面
      } finally {
        pendingPosters.delete(filePath)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker))
}

function showToast(message: string, kind: 'error' | 'success' = 'error'): void {
  toastText.value = message
  toastKind.value = kind
  toastVisible.value = true
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    toastVisible.value = false
  }, 2400)
}

function scheduleHide(): void {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    if (
      snapshot.value.state === 'playing' &&
      hasMedia.value &&
      !queueOpen.value &&
      !shortcutsOpen.value &&
      !adjustOpen.value &&
      !resumePrompt.value &&
      !pointerInControls.value &&
      !rateMenuOpen.value &&
      !dragging.value
    ) {
      controlsHidden.value = true
    }
  }, IDLE_MS)
}

function revealControls(): void {
  controlsHidden.value = false
  scheduleHide()
}

function readBufferedMs(video: HTMLVideoElement): number {
  const ranges = video.buffered
  if (!ranges || ranges.length === 0) return 0
  return ranges.end(ranges.length - 1) * 1000
}

function clearResolution(): void {
  resolution.value = null
}

function updateResolution(): void {
  const video = videoElement
  if (!video || !video.videoWidth || !video.videoHeight) {
    resolution.value = null
    return
  }
  resolution.value = { width: video.videoWidth, height: video.videoHeight }
}

async function openItem(id: string, opts: { allowResume?: boolean } = {}): Promise<void> {
  const item = items.value.find((entry) => entry.id === id)
  if (!item || !controller.value) return
  const token = ++openToken
  activeId.value = id
  bufferedMs.value = 0
  thumbnailUrl.value = null
  resumePrompt.value = null
  clearResolution()
  persist()
  revealControls()
  void ensurePosters([item.filePath])

  const saved = Number(localStorage.getItem(`${POS_PREFIX}${item.filePath}`) ?? 0)
  const canResume = opts.allowResume !== false && saved >= RESUME_THRESHOLD_MS
  try {
    if (await window.hfplay.needsTranscode(item.filePath)) {
      showToast('正在转码，首次打开会比较慢', 'success')
    }
    const playable = await window.hfplay.ensurePlayable(item.filePath)
    if (token !== openToken) return
    if (playable.transcoded) transcodedIds.add(id)
    await controller.value.open({ kind: 'file', uri: window.hfplay.toMediaUrl(playable.path) })
    if (token !== openToken) return
    // 只提示、不自动跳转：由用户决定继续播放还是从头开始
    if (canResume) resumePrompt.value = { positionMs: saved }
  } catch (error) {
    if (token !== openToken) return
    const message = error instanceof Error ? error.message : String(error)
    showToast(`无法打开：${message || '转码失败'}`)
  }
}

function resumePlay(): void {
  const prompt = resumePrompt.value
  if (!prompt) return
  resumePrompt.value = null
  void controller.value?.seek(prompt.positionMs)
  revealControls()
}

function restartPlay(): void {
  const item = activeItem.value
  resumePrompt.value = null
  if (item) clearPosition(item.filePath)
  void controller.value?.seek(0)
  revealControls()
}

function dismissResume(): void {
  resumePrompt.value = null
  revealControls()
}

async function retryWithTranscode(id: string): Promise<void> {
  const item = items.value.find((entry) => entry.id === id)
  if (!item || !controller.value) return
  const token = ++openToken
  try {
    const playable = await window.hfplay.ensurePlayable(item.filePath, true)
    if (token !== openToken) return
    await controller.value.open({ kind: 'file', uri: window.hfplay.toMediaUrl(playable.path) })
  } catch (error) {
    if (token !== openToken) return
    const message = error instanceof Error ? error.message : String(error)
    showToast(`转码失败：${message || '未知错误'}`)
  }
}

async function openPaths(paths: string[]): Promise<void> {
  const valid = paths.filter(isVideo)
  if (!valid.length) {
    showToast('没有可播放的视频文件')
    return
  }
  const known = new Set(items.value.map((item) => item.filePath))
  const fresh = valid.filter((filePath) => !known.has(filePath))
  if (fresh.length) {
    const added = fresh.map(makeItem)
    items.value = [...items.value, ...added]
    persist()
    void ensurePosters(fresh)
    showToast('已添加到播放列表', 'success')
    await openItem(added[0].id)
  } else {
    const existing = items.value.find((item) => item.filePath === valid[0])
    if (existing) await openItem(existing.id)
  }
}

// 播放结束后的下一项由播放模式决定；自动连播不弹断点续播提示
function playNext(): void {
  const list = items.value
  if (!list.length) return
  const currentMode = mode.value

  if (currentMode === 'repeat-one') {
    if (activeId.value) void openItem(activeId.value, { allowResume: false })
    return
  }
  if (currentMode === 'shuffle') {
    const others = list.filter((item) => item.id !== activeId.value)
    if (!others.length) {
      if (activeId.value) void openItem(activeId.value, { allowResume: false })
      return
    }
    const pick = others[Math.floor(Math.random() * others.length)]
    if (pick) void openItem(pick.id, { allowResume: false })
    return
  }
  const next = list[activeIndex.value + 1]
  if (next) {
    void openItem(next.id, { allowResume: false })
    return
  }
  if (currentMode === 'repeat-all') {
    void openItem(list[0].id, { allowResume: false })
  }
  // sequence 到末尾不自动切换，画面停在结束帧
}

async function pickFiles(): Promise<void> {
  if (pickingFiles.value) return
  pickingFiles.value = true
  try {
    const paths = await window.hfplay.pickFiles()
    if (paths.length) await openPaths(paths)
  } finally {
    pickingFiles.value = false
  }
}

async function pickFolder(): Promise<void> {
  if (pickingFiles.value) return
  pickingFiles.value = true
  try {
    const paths = await window.hfplay.pickFolder()
    if (paths.length) await openPaths(paths)
    else showToast('文件夹里没有找到视频文件')
  } finally {
    pickingFiles.value = false
  }
}

function cycleMode(): void {
  const index = PLAY_MODES.indexOf(mode.value)
  mode.value = PLAY_MODES[(index + 1) % PLAY_MODES.length]
  localStorage.setItem(MODE_KEY, mode.value)
  showToast(MODE_LABEL[mode.value], 'success')
  revealControls()
}

function toggleAdjust(): void {
  adjustOpen.value = !adjustOpen.value
  revealControls()
}

function closeAdjust(): void {
  adjustOpen.value = false
  revealControls()
}

function changeAdjust(patch: Partial<VideoAdjust>): void {
  videoAdjust.value = { ...videoAdjust.value, ...patch }
  localStorage.setItem(ADJUST_KEY, JSON.stringify(videoAdjust.value))
  revealControls()
}

function resetAdjust(): void {
  videoAdjust.value = { ...DEFAULT_ADJUST }
  localStorage.setItem(ADJUST_KEY, JSON.stringify(videoAdjust.value))
  revealControls()
}

function togglePlay(): void {
  if (!controller.value) return
  if (snapshot.value.state === 'playing') void controller.value.pause()
  else void controller.value.play()
}

function stop(): void {
  void controller.value?.stop()
  activeId.value = null
  bufferedMs.value = 0
  resumePrompt.value = null
  persist()
}

function skip(seconds: number): void {
  void controller.value?.seek(snapshot.value.positionMs + seconds * 1000)
}

function seek(positionMs: number): void {
  void controller.value?.seek(positionMs)
}

function setVolume(value: number): void {
  void controller.value?.setVolume(value)
}

function toggleMute(): void {
  void controller.value?.toggleMute()
}

function onProgressHover(positionMs: number | null): void {
  if (thumbTimer) clearTimeout(thumbTimer)
  const token = ++thumbToken
  const item = activeItem.value
  if (positionMs === null || positionMs < 0 || !item) {
    thumbnailUrl.value = null
    return
  }
  thumbTimer = setTimeout(async () => {
    try {
      const url = await window.hfplay.getThumbnail(item.filePath, positionMs)
      if (token === thumbToken) thumbnailUrl.value = url
    } catch {
      if (token === thumbToken) thumbnailUrl.value = null
    }
  }, 120)
}

async function togglePip(): Promise<void> {
  const video = videoElement
  if (!video || !pipSupported.value) return
  try {
    if (document.pictureInPictureElement === video) await document.exitPictureInPicture()
    else await video.requestPictureInPicture()
  } catch {
    showToast('无法进入画中画')
  }
}

function onEnterPip(): void {
  pipActive.value = true
  revealControls()
}

function onLeavePip(): void {
  pipActive.value = false
  revealControls()
}

function setRate(value: number): void {
  void controller.value?.setRate(value)
  localStorage.setItem(RATE_KEY, String(value))
}

function onRateMenuOpen(open: boolean): void {
  rateMenuOpen.value = open
  revealControls()
}

function removeItem(id: string): void {
  const index = items.value.findIndex((item) => item.id === id)
  if (index < 0) return
  const wasActive = activeId.value === id
  const next = items.value[index + 1] ?? items.value[index - 1] ?? null
  const removedPath = items.value[index].filePath
  items.value = items.value.filter((item) => item.id !== id)
  delete durations.value[id]
  delete posters.value[removedPath]
  transcodedIds.delete(id)
  if (wasActive) {
    activeId.value = null
    bufferedMs.value = 0
    resumePrompt.value = null
    if (next) void openItem(next.id, { allowResume: false })
    else void controller.value?.stop()
  }
  persist()
}

function clearQueue(): void {
  void controller.value?.stop()
  items.value = []
  activeId.value = null
  durations.value = {}
  posters.value = {}
  bufferedMs.value = 0
  resumePrompt.value = null
  persist()
}

// 用 id 重排：播放列表搜索过滤后，拖拽索引与原列表不再一一对应
function reorderQueue(fromId: string, beforeId: string | null): void {
  if (fromId === beforeId) return
  const next = [...items.value]
  const fromIndex = next.findIndex((item) => item.id === fromId)
  if (fromIndex < 0) return
  const [moved] = next.splice(fromIndex, 1)
  if (!moved) return
  let to = next.length
  if (beforeId !== null) {
    const anchor = next.findIndex((item) => item.id === beforeId)
    if (anchor >= 0) to = anchor
  }
  next.splice(to, 0, moved)
  items.value = next
  persist()
}

function toggleShortcuts(): void {
  shortcutsOpen.value = !shortcutsOpen.value
  revealControls()
}

function closeShortcuts(): void {
  shortcutsOpen.value = false
  revealControls()
}

function selectItem(id: string): void {
  void openItem(id)
}

function closeQueue(): void {
  queueOpen.value = false
  revealControls()
}

function toggleQueue(): void {
  queueOpen.value = !queueOpen.value
  revealControls()
}

function toggleFullscreen(): void {
  fullscreen.value = !fullscreen.value
  window.hfplay.setFullScreen(fullscreen.value)
  revealControls()
}

function onControlsHover(inside: boolean): void {
  pointerInControls.value = inside
  if (inside) revealControls()
}

function winMinimize(): void {
  window.hfplay.minimize()
}

function winMaximize(): void {
  window.hfplay.toggleMaximize()
}

function winClose(): void {
  window.hfplay.close()
}

function onKeydown(event: KeyboardEvent): void {
  const tag = (event.target as HTMLElement | null)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA') return
  revealControls()

  switch (event.key) {
    case ' ':
      event.preventDefault()
      togglePlay()
      break
    case 'ArrowLeft':
      event.preventDefault()
      skip(-10)
      break
    case 'ArrowRight':
      event.preventDefault()
      skip(10)
      break
    case 'ArrowUp':
      event.preventDefault()
      setVolume(snapshot.value.volume + 0.1)
      break
    case 'ArrowDown':
      event.preventDefault()
      setVolume(snapshot.value.volume - 0.1)
      break
    case 'f':
    case 'F':
      toggleFullscreen()
      break
    case 'l':
    case 'L':
      toggleQueue()
      break
    case '?':
      toggleShortcuts()
      break
    case 'Escape':
      if (shortcutsOpen.value) closeShortcuts()
      else if (adjustOpen.value) closeAdjust()
      else if (resumePrompt.value) dismissResume()
      else if (dragging.value) dragging.value = false
      else if (fullscreen.value) toggleFullscreen()
      else if (queueOpen.value) closeQueue()
      break
    default:
      break
  }
}

function onPointerMove(): void {
  revealControls()
}

function onDragOver(event: DragEvent): void {
  event.preventDefault()
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  dragging.value = true
}

function onDragLeave(event: DragEvent): void {
  if (!event.relatedTarget) dragging.value = false
}

function onDrop(event: DragEvent): void {
  event.preventDefault()
  dragging.value = false
  const files = Array.from(event.dataTransfer?.files ?? [])
  const paths = files
    .map((file) => window.hfplay.pathForFile(file))
    .filter((p): p is string => Boolean(p))
  if (paths.length) void openPaths(paths)
}

watch([() => snapshot.value.state, queueOpen, dragging, fullscreen, shortcutsOpen, adjustOpen], () =>
  revealControls(),
)

onMounted(() => {
  const exposed = stage.value as unknown as { videoEl: HTMLVideoElement | null } | null
  videoElement = exposed?.videoEl ?? null
  const video = videoElement

  if (video) {
    video.addEventListener('enterpictureinpicture', onEnterPip)
    video.addEventListener('leavepictureinpicture', onLeavePip)
    video.addEventListener('loadstart', clearResolution)
    video.addEventListener('loadedmetadata', updateResolution)
    video.addEventListener('resize', updateResolution)
    const ctrl = new DefaultPlaybackController(createKernel(video))
    unsubscribe = ctrl.subscribe((event: PlaybackEvent) => {
      if (event.type === 'time' || event.type === 'state') {
        snapshot.value = ctrl.snapshot
      } else if (event.type === 'error') {
        const item = activeItem.value
        if (item && !transcodedIds.has(item.id)) {
          transcodedIds.add(item.id)
          showToast('解码失败，正在转码重试', 'success')
          void retryWithTranscode(item.id)
        } else {
          showToast(event.payload.message)
        }
      }
      if (event.type === 'time') {
        const current = activeItem.value
        if (current && ctrl.snapshot.durationMs > 0) {
          durations.value = { ...durations.value, [current.id]: ctrl.snapshot.durationMs }
        }
        bufferedMs.value = readBufferedMs(video)
      }
      if (event.type === 'state' && event.payload === 'ended') {
        const finished = activeItem.value
        if (finished) clearPosition(finished.filePath)
        playNext()
      }
    })
    controller.value = ctrl
    const savedRate = Number(localStorage.getItem(RATE_KEY) ?? 1)
    void ctrl.setRate(Number.isFinite(savedRate) && savedRate >= 0.25 ? savedRate : 1)
    restore()
    if (activeId.value) void openItem(activeId.value)
  }

  // 旋转 90/270 度的画面补偿依赖舞台实时尺寸，播放列表展开/收起也会改变它
  if (stageArea.value && typeof ResizeObserver !== 'undefined') {
    stageSize.value = { w: stageArea.value.clientWidth, h: stageArea.value.clientHeight }
    resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (rect) stageSize.value = { w: rect.width, h: rect.height }
    })
    resizeObserver.observe(stageArea.value)
  }

  window.addEventListener('keydown', onKeydown)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('dragover', onDragOver)
  window.addEventListener('dragleave', onDragLeave)
  window.addEventListener('drop', onDrop)

  // 冷启动时主进程可能早于渲染层拿到双击文件路径，这里注册监听后再通知主进程可以投递
  unsubscribeOpenFiles = window.hfplay.onOpenFiles((paths) => {
    void openPaths(paths)
  })
  window.hfplay.notifyRendererReady()

  positionTimer = setInterval(() => {
    const item = activeItem.value
    if (!item) return
    if (snapshot.value.state === 'ended') {
      clearPosition(item.filePath)
      return
    }
    // 续播提示未处理前不覆盖上次进度，否则视频从头自动播放会把记录冲掉
    if (resumePrompt.value) return
    if (snapshot.value.positionMs > 0) {
      localStorage.setItem(
        `${POS_PREFIX}${item.filePath}`,
        String(Math.floor(snapshot.value.positionMs)),
      )
    }
  }, 5000)

  revealControls()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('dragover', onDragOver)
  window.removeEventListener('dragleave', onDragLeave)
  window.removeEventListener('drop', onDrop)
  videoElement?.removeEventListener('enterpictureinpicture', onEnterPip)
  videoElement?.removeEventListener('leavepictureinpicture', onLeavePip)
  videoElement?.removeEventListener('loadstart', clearResolution)
  videoElement?.removeEventListener('loadedmetadata', updateResolution)
  videoElement?.removeEventListener('resize', updateResolution)
  resizeObserver?.disconnect()
  if (positionTimer) clearInterval(positionTimer)
  if (toastTimer) clearTimeout(toastTimer)
  if (idleTimer) clearTimeout(idleTimer)
  if (thumbTimer) clearTimeout(thumbTimer)
  unsubscribe?.()
  unsubscribeOpenFiles?.()
})
</script>

<template>
  <div
    class="app-shell"
    :class="{ fullscreen, empty: !hasMedia, 'show-toast': toastVisible, 'queue-open': queueOpen }"
  >
    <header class="titlebar">
      <div v-if="kind === 'mac'" class="traffic">
        <button type="button" title="最小化" aria-label="最小化" @click="winMinimize"></button>
        <button type="button" title="最大化" aria-label="最大化" @click="winMaximize"></button>
        <button type="button" title="关闭" aria-label="关闭" @click="winClose"></button>
      </div>
      <div class="title-brand" aria-hidden="true">
        <svg class="brand-glyph" viewBox="128 120 256 272">
          <rect class="glyph-bar" x="142" y="132" width="50" height="248" rx="12" />
          <rect class="glyph-bar" x="320" y="132" width="50" height="248" rx="12" />
          <path class="glyph-arrow" d="M192 194 L192 318 L320 256 Z" />
        </svg>
      </div>
      <div class="win-title">{{ fileName || 'Hfplayer' }}</div>
      <div v-if="kind === 'win'" class="win-ctrls">
        <button type="button" title="最小化" aria-label="最小化" @click="winMinimize">−</button>
        <button type="button" title="最大化" aria-label="最大化" @click="winMaximize">□</button>
        <button type="button" title="关闭" aria-label="关闭" @click="winClose">×</button>
      </div>
    </header>

    <div class="viewport">
      <div ref="stageArea" class="stage-area">
        <VideoStage ref="stage" :hidden="!hasMedia" :video-style="videoStyle" />

        <div v-if="!hasMedia" class="empty-state">
          <div class="empty-mark">
            <svg class="brand-glyph" viewBox="128 120 256 272" aria-hidden="true">
              <rect class="glyph-bar" x="142" y="132" width="50" height="248" rx="12" />
              <rect class="glyph-bar" x="320" y="132" width="50" height="248" rx="12" />
              <path class="glyph-arrow" d="M192 194 L192 318 L320 256 Z" />
            </svg>
          </div>
          <div class="empty-title">把视频拖进来</div>
          <div class="empty-sub">或点击下方按钮选择本地文件</div>
          <div class="empty-actions">
            <button type="button" class="primary-btn" :disabled="pickingFiles" @click="pickFiles">打开文件</button>
            <button type="button" class="secondary-btn" :disabled="pickingFiles" @click="pickFolder">添加文件夹</button>
          </div>
          <div class="empty-hint">支持 MP4 / WebM / MKV / H.265 等，其他格式自动转码；空格播放暂停，F 全屏</div>
        </div>

        <div v-if="resumePrompt" class="resume-bar">
          <span class="resume-text">上次播放到 {{ formatTime(resumePrompt.positionMs) }}，是否继续？</span>
          <button type="button" class="resume-primary" @click="resumePlay">继续播放</button>
          <button type="button" class="resume-secondary" @click="restartPlay">从头开始</button>
          <button type="button" class="resume-close" title="关闭" aria-label="关闭" @click="dismissResume">×</button>
        </div>

        <div v-if="dragging" class="drop-layer">
          <div class="drop-box"></div>
          <div class="drop-inner">
            <div class="drop-title">松开即可播放</div>
            <div class="drop-sub">支持常见格式，其他格式自动转码</div>
          </div>
        </div>

        <ControlBar
          :snapshot="snapshot"
          :has-media="hasMedia"
          :hidden="controlsHidden"
          :buffered-ms="bufferedMs"
          :thumbnail-url="thumbnailUrl"
          :resolution="resolution"
          :pip-active="pipActive"
          :pip-supported="pipSupported"
          :mode="mode"
          :adjust-active="adjustActive"
          @toggle-play="togglePlay"
          @stop="stop"
          @skip="skip"
          @seek="seek"
          @set-volume="setVolume"
          @toggle-mute="toggleMute"
          @toggle-queue="toggleQueue"
          @toggle-fullscreen="toggleFullscreen"
          @set-rate="setRate"
          @rate-open="onRateMenuOpen"
          @hover-progress="onProgressHover"
          @toggle-pip="togglePip"
          @toggle-shortcuts="toggleShortcuts"
          @cycle-mode="cycleMode"
          @toggle-adjust="toggleAdjust"
          @hover="onControlsHover"
        />

        <AdjustPanel
          :open="adjustOpen"
          :adjust="videoAdjust"
          @close="closeAdjust"
          @change="changeAdjust"
          @reset="resetAdjust"
        />

        <div class="toast" :class="toastKind">
          <span class="toast-dot"></span>
          <span>{{ toastText }}</span>
        </div>

        <div class="fs-hint">按 ESC 退出全屏</div>
      </div>

      <ShortcutPanel :open="shortcutsOpen" @close="closeShortcuts" />

      <Playlist
        :items="items"
        :active-id="activeId"
        :durations="durations"
        :posters="posters"
        :open="queueOpen"
        :picking-files="pickingFiles"
        @select="selectItem"
        @remove="removeItem"
        @reorder="reorderQueue"
        @pick="pickFiles"
        @pick-folder="pickFolder"
        @clear="clearQueue"
        @close="closeQueue"
      />
    </div>
  </div>
</template>
