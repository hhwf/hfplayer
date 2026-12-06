import { existsSync } from 'node:fs'
import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { app } from 'electron'
import ffmpegPath from 'ffmpeg-static'

const DIRECT_PLAY_EXT = new Set(['.mp4', '.m4v', '.webm', '.ogv'])
const running = new Map<string, Promise<unknown>>()
const activeProcesses = new Set<ChildProcess>()

type PlayableResult = { path: string; transcoded: boolean }

export function needsTranscode(filePath: string): boolean {
  return !DIRECT_PLAY_EXT.has(path.extname(filePath).toLowerCase())
}

function cacheKey(filePath: string, size: number, mtimeMs: number, force: boolean): string {
  const seed = `${filePath}|${size}|${mtimeMs}|${force ? 'force' : 'normal'}`
  return createHash('sha1').update(seed).digest('hex').slice(0, 16)
}

async function cachedPath(filePath: string, force: boolean): Promise<{ key: string; target: string } | null> {
  try {
    const info = await stat(filePath)
    const key = cacheKey(filePath, info.size, info.mtimeMs, force)
    const dir = path.join(app.getPath('temp'), 'hfplay-transcode')
    return { key, target: path.join(dir, `${key}.mp4`) }
  } catch {
    return null
  }
}

async function targetExists(target: string): Promise<boolean> {
  try {
    const info = await stat(target)
    return info.isFile() && info.size > 0
  } catch {
    return false
  }
}

function resolveFfmpegPath(): string {
  const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const appPath = app.getAppPath()
  const unpackedAppPath = appPath.endsWith('app.asar')
    ? appPath.replace(/app\.asar$/, 'app.asar.unpacked')
    : appPath
  const candidates = [
    process.env.FFMPEG_BIN,
    path.join(unpackedAppPath, 'node_modules', 'ffmpeg-static', binName),
    path.join(appPath, 'node_modules', 'ffmpeg-static', binName),
    ffmpegPath,
  ]
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate
  }
  throw new Error('未找到 ffmpeg 可执行文件')
}

async function spawnFfmpeg(args: string[]): Promise<void> {
  const bin = resolveFfmpegPath()
  await mkdir(path.dirname(args[args.length - 1]), { recursive: true })

  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, args, {
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'pipe'],
    }) as unknown as ChildProcessWithoutNullStreams
    activeProcesses.add(child)
    let stderr = ''

    child.stderr.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString()).slice(-4000)
    })
    child.on('error', (error: Error) => {
      activeProcesses.delete(child)
      reject(error)
    })
    child.on('close', (code: number | null) => {
      activeProcesses.delete(child)
      if (code === 0) resolve()
      else reject(new Error(stderr.trim() || `ffmpeg 退出码 ${code}`))
    })
  })
}

async function runFfmpeg(filePath: string, target: string): Promise<void> {
  await spawnFfmpeg([
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    filePath,
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-movflags',
    '+faststart',
    target,
  ])
}

export async function ensurePlayable(filePath: string, force = false): Promise<PlayableResult> {
  if (!force && !needsTranscode(filePath)) return { path: filePath, transcoded: false }

  const entry = await cachedPath(filePath, force)
  if (!entry) throw new Error('源文件不存在或无法读取')

  if (await targetExists(entry.target)) {
    return { path: entry.target, transcoded: true }
  }

  const pending = running.get(entry.key)
  if (pending) {
    await pending
    return { path: entry.target, transcoded: true }
  }

  const task = runFfmpeg(filePath, entry.target)
    .then(() => entry.target)
    .catch(async (error: unknown) => {
      await unlink(entry.target).catch(() => {})
      throw error
    })
    .finally(() => running.delete(entry.key))

  running.set(entry.key, task)
  return { path: await task, transcoded: true }
}

export async function getThumbnail(filePath: string, timeMs: number): Promise<string> {
  const info = await stat(filePath)
  const bucket = Math.max(0, Math.round(timeMs / 1000))
  const seed = `thumb|${filePath}|${info.size}|${info.mtimeMs}|${bucket}`
  const key = `thumb:${createHash('sha1').update(seed).digest('hex').slice(0, 16)}`
  const target = path.join(app.getPath('temp'), 'hfplay-transcode', 'thumbs', `${key}.jpg`)

  if (!(await targetExists(target))) {
    const pending = running.get(key)
    if (!pending) {
      const task = spawnFfmpeg([
        '-hide_banner',
        '-loglevel',
        'error',
        '-y',
        '-ss',
        String(bucket),
        '-i',
        filePath,
        '-frames:v',
        '1',
        '-vf',
        'scale=160:-2',
        '-q:v',
        '5',
        target,
      ])
        .catch(async (error: unknown) => {
          await unlink(target).catch(() => {})
          throw error
        })
        .finally(() => running.delete(key))
      running.set(key, task)
      await task
    } else {
      await pending
    }
  }

  const buffer = await readFile(target)
  return `data:image/jpeg;base64,${buffer.toString('base64')}`
}

export function cancelAllTranscodes(): void {
  activeProcesses.forEach((child) => child.kill())
  activeProcesses.clear()
  running.clear()
}
