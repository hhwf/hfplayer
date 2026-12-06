/// <reference types="vite/client" />

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<Record<string, unknown>, Record<string, unknown>, unknown>
  export default component
}

export interface HfplayApi {
  platformKind: 'mac' | 'win'
  modifierLabel: string
  pickFiles(): Promise<string[]>
  pickFolder(): Promise<string[]>
  pathForFile(file: File): string
  toMediaUrl(filePath: string): string
  needsTranscode(filePath: string): Promise<boolean>
  ensurePlayable(filePath: string, force?: boolean): Promise<{ path: string; transcoded: boolean }>
  getThumbnail(filePath: string, timeMs: number): Promise<string>
  onOpenFiles(cb: (paths: string[]) => void): () => void
  notifyRendererReady(): void
  minimize(): void
  toggleMaximize(): void
  close(): void
  setFullScreen(flag: boolean): void
}

declare global {
  interface Window {
    hfplay: HfplayApi
  }
}
