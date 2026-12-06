import type { PlaybackKernel } from '../types'
import { Html5Kernel } from './html5'

export function createKernel(video: HTMLVideoElement): PlaybackKernel {
  return new Html5Kernel(video)
}
