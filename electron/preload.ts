import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { IpcRendererEvent } from 'electron'
import { platform } from './platform'

contextBridge.exposeInMainWorld('hfplay', {
  platformKind: platform.kind,
  modifierLabel: platform.modifierLabel,

  pickFiles: (): Promise<string[]> => ipcRenderer.invoke('dialog:pickFiles'),
  pickFolder: (): Promise<string[]> => ipcRenderer.invoke('dialog:pickFolder'),
  pathForFile: (file: File): string => webUtils.getPathForFile(file),
  toMediaUrl: (filePath: string): string => `hfplay://media/${encodeURIComponent(filePath)}`,
  needsTranscode: (filePath: string): Promise<boolean> => ipcRenderer.invoke('media:needsTranscode', filePath),
  ensurePlayable: (filePath: string, force = false): Promise<{ path: string; transcoded: boolean }> =>
    ipcRenderer.invoke('media:ensurePlayable', filePath, force),
  getThumbnail: (filePath: string, timeMs: number): Promise<string> =>
    ipcRenderer.invoke('media:getThumbnail', filePath, timeMs),

  // 双击视频文件打开时，主进程把路径推给渲染层；冷启动路径会等渲染层通知就绪后再投递
  onOpenFiles: (cb: (paths: string[]) => void): (() => void) => {
    const listener = (_event: IpcRendererEvent, paths: string[]): void => cb(paths)
    ipcRenderer.on('app:openFiles', listener)
    return () => ipcRenderer.removeListener('app:openFiles', listener)
  },
  notifyRendererReady: (): void => ipcRenderer.send('app:rendererReady'),

  minimize: (): void => ipcRenderer.send('win:minimize'),
  toggleMaximize: (): void => ipcRenderer.send('win:toggleMaximize'),
  close: (): void => ipcRenderer.send('win:close'),
  setFullScreen: (flag: boolean): void => ipcRenderer.send('win:setFullScreen', flag),
})
