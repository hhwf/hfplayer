import type {
  MediaSource,
  PlaybackEvent,
  PlaybackKernel,
  PlaybackSnapshot,
} from '../types'
import { emptySnapshot } from '../types'

const EMIT_INTERVAL_MS = 200
const RATE_MIN = 0.25
const RATE_MAX = 4

export class Html5Kernel implements PlaybackKernel {
  private handler: (event: PlaybackEvent) => void = () => {}
  private lastEmit = 0
  private rate = 1
  private readonly bound: Array<[string, EventListener]> = []

  constructor(private readonly video: HTMLVideoElement) {
    this.video.volume = emptySnapshot().volume
    this.video.defaultPlaybackRate = this.rate
    this.video.playbackRate = this.rate
    this.bind()
  }

  onEvent(handler: (event: PlaybackEvent) => void): void {
    this.handler = handler
  }

  async open(source: MediaSource): Promise<void> {
    const url = source.kind === 'file' ? source.uri : source.url
    this.video.src = url
    this.video.load()
    // load() 会把 playbackRate 重置为 defaultPlaybackRate，切换文件后必须重新应用
    this.video.defaultPlaybackRate = this.rate
    this.video.playbackRate = this.rate
    try {
      await this.video.play()
    } catch {
      // 解码失败交给 error 事件上报，不向上抛异常
    }
  }

  async play(): Promise<void> {
    try {
      await this.video.play()
    } catch {
      // 同上
    }
  }

  async pause(): Promise<void> {
    this.video.pause()
  }

  async stop(): Promise<void> {
    this.video.pause()
    this.video.removeAttribute('src')
    this.video.load()
    this.video.defaultPlaybackRate = this.rate
    this.video.playbackRate = this.rate
  }

  async seek(positionMs: number): Promise<void> {
    if (!Number.isFinite(positionMs)) return
    this.video.currentTime = Math.max(0, positionMs / 1000)
  }

  async setVolume(value: number): Promise<void> {
    this.video.volume = Math.min(1, Math.max(0, value))
  }

  async setMuted(muted: boolean): Promise<void> {
    this.video.muted = muted
  }

  async setRate(value: number): Promise<void> {
    if (!Number.isFinite(value)) return
    const rate = Math.min(RATE_MAX, Math.max(RATE_MIN, value))
    this.rate = rate
    this.video.defaultPlaybackRate = rate
    this.video.playbackRate = rate
  }

  dispose(): void {
    this.bound.forEach(([name, fn]) => this.video.removeEventListener(name, fn))
    this.bound.length = 0
    this.video.pause()
  }

  private on(name: string, fn: EventListener): void {
    this.video.addEventListener(name, fn)
    this.bound.push([name, fn])
  }

  private bind(): void {
    this.on('loadedmetadata', () => this.emitTime(true))
    this.on('durationchange', () => this.emitTime(true))
    this.on('timeupdate', () => this.emitTime(false))
    this.on('volumechange', () => this.emitTime(true))
    this.on('ratechange', () => this.emitTime(true))
    this.on('play', () => this.emit({ type: 'state', payload: 'playing' }))
    this.on('pause', () => {
      if (this.video.ended) return
      this.emit({ type: 'state', payload: 'paused' })
    })
    this.on('ended', () => this.emit({ type: 'state', payload: 'ended' }))
    this.on('error', () => {
      this.emit({
        type: 'error',
        payload: { code: 'MEDIA_ERROR', message: '无法打开该文件，格式可能不受支持' },
      })
    })
  }

  private snapshot(): PlaybackSnapshot {
    const duration = Number.isFinite(this.video.duration) ? this.video.duration : 0
    return {
      state: this.video.paused ? 'paused' : 'playing',
      positionMs: Math.max(0, this.video.currentTime * 1000),
      durationMs: Math.max(0, duration * 1000),
      volume: this.video.volume,
      muted: this.video.muted,
      rate: this.video.playbackRate,
    }
  }

  private emitTime(force: boolean): void {
    const now = Date.now()
    if (!force && now - this.lastEmit < EMIT_INTERVAL_MS) return
    this.lastEmit = now
    this.emit({ type: 'time', payload: this.snapshot() })
  }

  private emit(event: PlaybackEvent): void {
    this.handler(event)
  }
}
