export type PlaybackState =
  | 'idle'
  | 'opening'
  | 'playing'
  | 'paused'
  | 'ended'
  | 'error'

export type MediaSource =
  | { kind: 'file'; uri: string }
  | { kind: 'url'; url: string }

export interface PlaybackSnapshot {
  state: PlaybackState
  positionMs: number
  durationMs: number
  volume: number
  muted: boolean
  rate: number
}

export type PlaybackEvent =
  | { type: 'time'; payload: PlaybackSnapshot }
  | { type: 'state'; payload: PlaybackState }
  | { type: 'error'; payload: { code: string; message: string } }

export interface PlaybackKernel {
  open(source: MediaSource): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  stop(): Promise<void>
  seek(positionMs: number): Promise<void>
  setVolume(value: number): Promise<void>
  setMuted(muted: boolean): Promise<void>
  setRate(value: number): Promise<void>
  onEvent(handler: (event: PlaybackEvent) => void): void
  dispose(): void
}

export interface PlaybackController {
  readonly snapshot: PlaybackSnapshot
  open(source: MediaSource): Promise<void>
  play(): Promise<void>
  pause(): Promise<void>
  stop(): Promise<void>
  seek(positionMs: number): Promise<void>
  setVolume(value: number): Promise<void>
  toggleMute(): Promise<void>
  setRate(value: number): Promise<void>
  subscribe(handler: (event: PlaybackEvent) => void): () => void
}

export interface PlaylistItem {
  id: string
  filePath: string
  name: string
}

export function emptySnapshot(): PlaybackSnapshot {
  return {
    state: 'idle',
    positionMs: 0,
    durationMs: 0,
    volume: 0.8,
    muted: false,
    rate: 1,
  }
}

export function formatTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

export type PlayMode = 'sequence' | 'repeat-one' | 'repeat-all' | 'shuffle'

export interface VideoAdjust {
  fit: 'contain' | 'fill' | 'cover'
  rotation: number
  flip: boolean
  brightness: number
  contrast: number
  saturate: number
}
