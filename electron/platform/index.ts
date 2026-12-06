import type { PlatformAdapter } from './types'
import { win } from './win'
import { mac } from './mac'

export type { PlatformAdapter }

// 全项目唯一允许出现 process.platform 分支的位置
export const platform: PlatformAdapter = process.platform === 'win32' ? win : mac
