<div align="center">

# Hfplayer

**一个沉浸式的桌面本地视频播放器，专注把本地文件播稳。**

![Electron](https://img.shields.io/badge/Electron-31-47848F?logo=electron&logoColor=white)
![Vue](https://img.shields.io/badge/Vue-3.5-42B883?logo=vuedotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Platform](https://img.shields.io/badge/Windows%20%7C%20macOS-5B8DEF)
![License](https://img.shields.io/badge/license-MIT-3BA55D)

</div>

基于 Electron + Vue 3 + TypeScript 的桌面播放器：纯黑画面区、悬浮控制条、右侧抽屉式播放列表。**只播本地文件**，不做媒体库、不做在线流、不做下载、不接账号与云端服务。

## 特性

- **格式兜底**：MP4 / M4V / WebM / OGV 直接交给 Chromium；MKV / AVI / TS / MOV / H.265 等由 ffmpeg 转成 H.264/AAC MP4 后再播，转码结果按文件路径、大小、修改时间缓存到临时目录。
- **播放控制**：播放 / 暂停 / 停止、进度拖动、音量与静音、六档倍速（0.5×–2.0×）、全屏、原生画中画、进度条悬停缩略图、控制条显示源分辨率与清晰度档位。
- **播放列表**：添加文件与整个文件夹、搜索过滤、拖拽排序、单项移除、ffmpeg 抽帧封面；侧栏展开时画面区同步让出 320px，视频自适应缩小。
- **续播与模式**：按文件路径记录进度，重新打开看过 5 秒以上的文件会询问「继续播放 / 从头开始」；顺序 / 单文件循环 / 列表循环 / 随机四种播放模式。
- **画面调整**：适应 / 拉伸 / 填充、旋转 0°/90°/180°/270°、水平镜像、亮度 / 对比度 / 饱和度；只作用于 `<video>` 的 CSS，不侵入播放控制层。
- **窗口与系统**：关闭时记忆窗口尺寸、位置与最大化状态；安装包注册视频扩展名，双击文件即可唤起已运行实例；`?` 打开快捷键面板。
- **持久化**：倍速、播放模式、画面参数与列表顺序写入 `localStorage`；窗口 bounds 写入 `userData/window-state.json`。

## 下载与安装

> 仓库本身不含预编译二进制，请从 [Releases](https://github.com/<owner>/<repo>/releases) 下载，或按下一节从源码构建。

| 平台 | 产物 | 状态 |
| --- | --- | --- |
| Windows 10 / 11 x64 | NSIS 安装包 `Hfplayer-<version>-setup.exe` | 可构建；简体中文安装向导、用户级安装、无需管理员权限 |
| macOS 12+（Intel / Apple Silicon） | dmg | 规划中，尚未产出与签名公证 |

当前未配置代码签名证书，Windows 安装时提示「未知发布者」属于预期行为。应用图标为方案 A「H·Play」：H 两竖之间的横笔化为向右播放箭头。

## 从源码运行

需要 Node.js 18+ 与 npm。

```bash
git clone https://github.com/<owner>/<repo>.git
cd <repo>
npm install
npm run dev
```

部分内置终端会注入 `ELECTRON_RUN_AS_NODE=1`，让 Electron 被当成纯 Node 启动。若报 `registerSchemesAsPrivileged` 相关错误，改用：

```bash
unset ELECTRON_RUN_AS_NODE NODE_OPTIONS && npm run dev
```

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 启动 Vite 与 Electron 开发窗口（改 `src/` 即时 HMR，改 `electron/` 自动重建窗口） |
| `npm run typecheck` | `vue-tsc --noEmit` 类型检查 |
| `npm run build` | 类型检查 + 构建渲染层与主进程 |
| `npm run dist:win` | 产出 Windows NSIS 安装包 |
| `npm run dist:mac` | 产出 macOS dmg（需签名与公证环境） |

国内网络下 `ffmpeg-static` 的二进制下载或打包工具链拉取可能超时，打包前建议先设镜像：

```bash
export ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/
export ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/
```

## 快速上手

打开文件的方式：把文件拖进窗口、点击空状态或控制条的「打开文件」、点击「添加文件夹」批量导入，或在安装后直接双击视频文件。

| 键 | 作用 |
| --- | --- |
| `Space` | 播放 / 暂停 |
| `←` / `→` | 后退 / 前进 10 秒 |
| `↑` / `↓` | 音量 +10% / −10% |
| `F` | 切换全屏 |
| `L` | 展开 / 收起播放列表 |
| `?` | 打开 / 关闭快捷键面板 |
| `Esc` | 依次关闭面板 / 提示 / 退出全屏 / 取消拖拽 |

一期快捷键不含修饰键。播放中静止 3 秒控制条自动淡出，任意输入重新唤出。

## 支持格式与已知限制

| 类别 | 格式 |
| --- | --- |
| 直连播放 | `mp4` `m4v` `webm` `ogv` |
| 转码兜底 | `mov` `mkv` `avi` `ts` `m2ts` `flv` `wmv` `mpg` `mpeg` `3gp`，以及 H.265 等 Chromium 解码失败的文件 |
| 不播放 | 在线流（HLS / DASH / RTSP）、m3u8 / BT / 网盘地址、HDR 与杜比 |

**字幕**：当前只有已经烧进画面的硬字幕能显示；MKV 内嵌的 ASS/SSA/SRT 软字幕轨、MP4 的 `mov_text` 与同目录外挂 `.srt` / `.ass` / `.vtt` 均不渲染。播放内核是裸 `<video>`，没有 `<track>` 挂载；转码只保留首条视频与音频流，字幕轨不会保留也不会烧录。

**一期明确不做**：字幕轨 / 音轨切换与外挂字幕、媒体库与元数据抓取、在线流与投屏、网络下载、账号与云同步、应用内自动更新、Linux 平台。

## 技术栈

| 层 | 选择 |
| --- | --- |
| 壳 | Electron 31 |
| 界面 | Vue 3 + TypeScript 5 + Vite 5 |
| 播放内核 | Chromium 内置 `<video>`，经 `PlaybackController` 隔离，便于二期替换内核 |
| 格式兜底 | `ffmpeg-static`（转码 + 抽帧缩略图 / 列表封面） |
| 本地媒体协议 | `hfplay://media/`，主进程实现 Range 206 响应以保证进度拖动 |
| 打包 | electron-builder 24（NSIS / dmg） |
| 持久化 | `localStorage` + `userData/window-state.json` |

## 路线图

- [ ] Windows / macOS 实机安装与播放验收
- [ ] macOS dmg 打包、签名与公证
- [ ] 出包后实测「双击视频文件打开」
- [ ] 字幕轨 / 音轨切换与外挂字幕（方向待定）
- [ ] 接入测试与 CI

## 贡献

欢迎提 issue 与 PR。改动时请保持两层约束：界面层只认 `PlaybackController` 接口，不直接读写 `<video>` 的播放属性；平台判断只允许出现在 `electron/platform/index.ts`，其余文件不写 `process.platform` 分支。

## 许可证

[MIT](LICENSE) © 2026 Hfplayer contributors
