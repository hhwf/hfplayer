import type {
  MediaSource,
  PlaybackController,
  PlaybackEvent,
  PlaybackKernel,
  PlaybackSnapshot,
} from './types'
import { emptySnapshot } from './types'

export class DefaultPlaybackController implements PlaybackController {
  private current: PlaybackSnapshot = emptySnapshot()
  private readonly listeners = new Set<(event: PlaybackEvent) => void>()

  constructor(private readonly kernel: PlaybackKernel) {
    kernel.onEvent((event) => {
      if (event.type === 'time') {
        this.current = {
          ...this.current,
          positionMs: event.payload.positionMs,
          durationMs: event.payload.durationMs,
          volume: event.payload.volume,
          muted: event.payload.muted,
          rate: event.payload.rate,
        }
      } else if (event.type === 'state') {
        this.current = { ...this.current, state: event.payload }
      } else {
        this.current = { ...this.current, state: 'error' }
      }
      this.emit(event)
    })
  }

  get snapshot(): PlaybackSnapshot {
    return { ...this.current }
  }

  subscribe(handler: (event: PlaybackEvent) => void): () => void {
    this.listeners.add(handler)
    return () => this.listeners.delete(handler)
  }

  async open(source: MediaSource): Promise<void> {
    this.current = { ...this.current, state: 'opening', positionMs: 0, durationMs: 0 }
    this.emit({ type: 'state', payload: 'opening' })
    await this.kernel.open(source)
  }

  async play(): Promise<void> {
    if (this.current.state === 'idle' || this.current.state === 'opening') return
    await this.kernel.play()
  }

  async pause(): Promise<void> {
    if (this.current.state === 'idle' || this.current.state === 'opening') return
    await this.kernel.pause()
  }

  async stop(): Promise<void> {
    await this.kernel.stop()
    this.current = { ...this.current, state: 'idle', positionMs: 0, durationMs: 0 }
    this.emit({ type: 'state', payload: 'idle' })
  }

  async seek(positionMs: number): Promise<void> {
    if (this.current.state === 'idle' || this.current.state === 'opening') return
    await this.kernel.seek(positionMs)
  }

  async setVolume(value: number): Promise<void> {
    const volume = Math.min(1, Math.max(0, value))
    this.current = { ...this.current, volume }
    await this.kernel.setVolume(volume)
  }

  async toggleMute(): Promise<void> {
    const muted = !this.current.muted
    this.current = { ...this.current, muted }
    await this.kernel.setMuted(muted)
  }

  async setRate(value: number): Promise<void> {
    if (!Number.isFinite(value)) return
    const rate = Math.min(4, Math.max(0.25, value))
    this.current = { ...this.current, rate }
    this.emit({ type: 'time', payload: this.snapshot })
    await this.kernel.setRate(rate)
  }

  private emit(event: PlaybackEvent): void {
    this.listeners.forEach((listener) => listener(event))
  }
}
