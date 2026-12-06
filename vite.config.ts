import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import electron from 'vite-plugin-electron/simple'
import { fileURLToPath, URL } from 'node:url'

type ElectronProcessHost = NodeJS.Process & {
  electronApp?: import('node:child_process').ChildProcess
}

// 插件默认执行 process.electronApp.once('exit', process.exit)，窗口一关就带走整个 dev 会话。
// 摘掉这个监听后 Vite 常驻：改 src/ 走 HMR 即时生效，改 electron/ 自动重建并重新拉起窗口，
// 全程都不需要重新执行 npm run dev。
function keepDevAlive(): void {
  const host = process as ElectronProcessHost
  const app = host.electronApp
  if (!app) return
  app.removeAllListeners('exit')
  // 进程退出后清空引用。否则下次重建时插件会 taskkill 一个已不存在的 PID，
  // taskkill 抛错会让 startup() 变成未处理的 rejected Promise，直接结束 Vite 进程。
  app.once('exit', () => {
    host.electronApp = undefined
  })
}

async function startElectron(startup: () => Promise<void>): Promise<void> {
  try {
    await startup()
  } catch (error) {
    // 兜底：任何启动异常都不能升级成未处理 rejection 杀死 dev server
    ;(process as ElectronProcessHost).electronApp = undefined
    console.warn('[Hfplayer] Electron 启动跳过：', error)
  }
  keepDevAlive()
}

export default defineConfig({
  base: './',
  plugins: [
    vue(),
    electron({
      main: {
        entry: 'electron/main.ts',
        onstart: ({ startup }) => startElectron(startup),
      },
      preload: {
        input: fileURLToPath(new URL('./electron/preload.ts', import.meta.url)),
        onstart: ({ startup }) => startElectron(startup),
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
