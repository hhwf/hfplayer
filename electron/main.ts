import { app, BrowserWindow, dialog, ipcMain, protocol, screen } from 'electron'
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import path from 'node:path'
import { platform } from './platform'
import { cancelAllTranscodes, ensurePlayable, getThumbnail, needsTranscode } from './transcode'

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'hfplay',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
])

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.ogv': 'video/ogg',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
}

const MIN_WIDTH = 640
const MIN_HEIGHT = 480
const VIDEO_EXT = new Set([
  'mp4', 'm4v', 'webm', 'ogv', 'mov',
  'mkv', 'avi', 'ts', 'm2ts', 'flv', 'wmv', 'mpg', 'mpeg', '3gp',
])

interface WindowState {
  x: number
  y: number
  width: number
  height: number
  maximized: boolean
}

let mainWindow: BrowserWindow | null = null
let rendererReady = false
const pendingOpenPaths = new Set<string>()

function windowStateFile(): string {
  return path.join(app.getPath('userData'), 'window-state.json')
}

function loadWindowState(): WindowState | null {
  try {
    const parsed = JSON.parse(readFileSync(windowStateFile(), 'utf8')) as Partial<WindowState>
    const { x, y, width, height } = parsed
    if (![x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    const bounds = { x: x as number, y: y as number, width: width as number, height: height as number }
    if (bounds.width < MIN_WIDTH || bounds.height < MIN_HEIGHT) return null
    // 显示器可能被拔掉或分辨率变化，位置不可见时回退到默认尺寸
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea
      return (
        bounds.x < area.x + area.width &&
        bounds.x + bounds.width > area.x &&
        bounds.y < area.y + area.height &&
        bounds.y + bounds.height > area.y
      )
    })
    if (!visible) return null
    return { ...bounds, maximized: Boolean(parsed.maximized) }
  } catch {
    return null
  }
}

function saveWindowState(win: BrowserWindow): void {
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    const state = { ...win.getBounds(), maximized: win.isMaximized() }
    writeFileSync(windowStateFile(), JSON.stringify(state))
  } catch {
    // 写状态失败不应阻塞退出
  }
}

function isVideoPath(filePath: string): boolean {
  return VIDEO_EXT.has(path.extname(filePath).toLowerCase().slice(1))
}

// 递归扫描文件夹里的视频文件：跳过隐藏目录，限制深度与总数，避免大目录卡死对话框
async function scanVideos(dir: string, depth = 0): Promise<string[]> {
  if (depth > 6) return []
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  const out: string[] = []
  for (const entry of entries) {
    if (out.length >= 500) break
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.')) continue
      out.push(...(await scanVideos(full, depth + 1)))
    } else if (entry.isFile() && isVideoPath(full)) {
      out.push(full)
    }
  }
  return out.slice(0, 500)
}

function collectArgvPaths(argv: string[]): string[] {
  return argv.filter((arg) => !arg.startsWith('-') && isVideoPath(arg))
}

function queueOpenPaths(paths: string[]): void {
  for (const filePath of paths) {
    if (isVideoPath(filePath)) pendingOpenPaths.add(filePath)
  }
  flushPendingPaths()
}

function flushPendingPaths(): void {
  if (!rendererReady || pendingOpenPaths.size === 0) return
  const win = mainWindow
  if (!win || win.isDestroyed()) return
  const paths = [...pendingOpenPaths]
  pendingOpenPaths.clear()
  win.webContents.send('app:openFiles', paths)
}

function resolveMediaPath(rawUrl: string): string {
  const pathname = new URL(rawUrl).pathname
  const decoded = decodeURIComponent(pathname)
  return decoded.startsWith('/') ? decoded.slice(1) : decoded
}

function toWebStream(filePath: string, start?: number, end?: number): ReadableStream {
  const stream = createReadStream(filePath, start === undefined ? undefined : { start, end })
  return Readable.toWeb(stream) as unknown as ReadableStream
}

function registerMediaProtocol(): void {
  protocol.handle('hfplay', async (request) => {
    let filePath: string
    try {
      filePath = resolveMediaPath(request.url)
    } catch {
      return new Response('Bad media url', { status: 400 })
    }
    const info = await stat(filePath).catch(() => null)
    if (!info || !info.isFile()) {
      return new Response('Media not found', { status: 404 })
    }

    const contentType = MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream'
    const range = request.headers.get('Range')

    if (range) {
      const matched = /bytes=(\d+)-(\d*)/.exec(range)
      const start = matched ? Number(matched[1]) : 0
      const end = matched && matched[2] ? Math.min(Number(matched[2]), info.size - 1) : info.size - 1
      if (start > end || start >= info.size) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${info.size}` },
        })
      }
      return new Response(toWebStream(filePath, start, end), {
        status: 206,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${start}-${end}/${info.size}`,
          'Accept-Ranges': 'bytes',
        },
      })
    }

    return new Response(toWebStream(filePath), {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(info.size),
        'Accept-Ranges': 'bytes',
      },
    })
  })
}

async function createWindow(): Promise<void> {
  const saved = loadWindowState()
  rendererReady = false
  mainWindow = new BrowserWindow({
    ...(saved
      ? { x: saved.x, y: saved.y, width: saved.width, height: saved.height }
      : { width: 1280, height: 720 }),
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    frame: false,
    title: 'Hfplayer',
    backgroundColor: '#141317',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  })

  mainWindow.on('close', () => {
    if (mainWindow) saveWindowState(mainWindow)
  })
  mainWindow.on('closed', () => {
    mainWindow = null
    rendererReady = false
  })

  if (saved?.maximized) mainWindow.maximize()

  const devUrl = process.env.VITE_DEV_SERVER_URL ?? process.env.ELECTRON_RENDERER_URL
  if (devUrl) {
    await mainWindow.loadURL(devUrl)
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }
}

function registerIpc(): void {
  let pickingFiles = false
  ipcMain.handle('dialog:pickFiles', async () => {
    if (pickingFiles) return []
    pickingFiles = true
    try {
      const result = await dialog.showOpenDialog({
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: '视频文件', extensions: [...VIDEO_EXT] }],
      })
      return result.canceled ? [] : result.filePaths
    } finally {
      pickingFiles = false
    }
  })

  ipcMain.handle('dialog:pickFolder', async () => {
    if (pickingFiles) return []
    pickingFiles = true
    try {
      const result = await dialog.showOpenDialog({ properties: ['openDirectory'] })
      if (result.canceled || !result.filePaths[0]) return []
      const found = await scanVideos(result.filePaths[0])
      return found.sort((a, b) => a.localeCompare(b, 'zh-CN'))
    } finally {
      pickingFiles = false
    }
  })

  ipcMain.handle('media:needsTranscode', (_event, filePath: string) => needsTranscode(filePath))
  ipcMain.handle('media:ensurePlayable', async (_event, filePath: string, force = false) =>
    ensurePlayable(filePath, Boolean(force)),
  )
  ipcMain.handle('media:getThumbnail', async (_event, filePath: string, timeMs: number) =>
    getThumbnail(filePath, Number(timeMs) || 0),
  )

  ipcMain.on('win:minimize', () => mainWindow?.minimize())
  ipcMain.on('win:toggleMaximize', () => {
    if (!mainWindow) return
    if (mainWindow.isMaximized()) mainWindow.unmaximize()
    else mainWindow.maximize()
  })
  ipcMain.on('win:close', () => mainWindow?.close())
  ipcMain.on('win:setFullScreen', (_event, flag: boolean) => {
    mainWindow?.setFullScreen(Boolean(flag))
  })

  // 渲染层注册完监听后才通知主进程，避免冷启动的文件路径在注册前丢失
  ipcMain.on('app:rendererReady', () => {
    rendererReady = true
    flushPendingPaths()
  })
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', (_event, argv) => {
    queueOpenPaths(collectArgvPaths(argv))
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    registerMediaProtocol()
    registerIpc()
    queueOpenPaths(collectArgvPaths(process.argv))
    void createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) void createWindow()
    })
  })
}

// macOS 双击文件时事件可能早于 whenReady，先缓存，等渲染层就绪再投递
app.on('open-file', (event, filePath) => {
  event.preventDefault()
  queueOpenPaths([filePath])
})

app.on('window-all-closed', () => {
  if (platform.kind === 'win') app.quit()
})

app.on('before-quit', () => cancelAllTranscodes())
