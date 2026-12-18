import type { BrowserWindow, Rectangle } from 'electron'
import { isPlainObject } from '../security/validatePayload'
import { SaveFileService } from './SaveFileService'

/** Remembered window: normal (not maximised) bounds, and whether it was maximised / fullscreen. */
export interface WindowState {
  width: number
  height: number
  x?: number
  y?: number
  maximized: boolean
  fullscreen: boolean
}

export const DEFAULT_WINDOW: WindowState = { width: 1280, height: 800, maximized: false, fullscreen: false }
export const MIN_SIZE = { width: 960, height: 540 }

const int = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined

export function sanitizeWindowState(v: unknown): WindowState {
  if (!isPlainObject(v)) return { ...DEFAULT_WINDOW }
  const width = int(v.width, MIN_SIZE.width, 16384)
  const height = int(v.height, MIN_SIZE.height, 16384)
  const x = int(v.x, -32768, 32767)
  const y = int(v.y, -32768, 32767)
  return {
    width: width ?? DEFAULT_WINDOW.width,
    height: height ?? DEFAULT_WINDOW.height,
    ...(x !== undefined && y !== undefined ? { x, y } : {}),
    maximized: v.maximized === true,
    fullscreen: v.fullscreen === true,
  }
}

/**
 * Keeps the remembered position only when the window's title area is on one of today's displays (a
 * monitor may have been unplugged); the size is shrunk to fit the largest display.
 */
export function fitToDisplays(s: WindowState, workAreas: Rectangle[]): WindowState {
  if (workAreas.length === 0) return s
  const maxW = Math.max(...workAreas.map((a) => a.width))
  const maxH = Math.max(...workAreas.map((a) => a.height))
  const out: WindowState = {
    ...s,
    width: Math.max(MIN_SIZE.width, Math.min(s.width, maxW)),
    height: Math.max(MIN_SIZE.height, Math.min(s.height, maxH)),
  }
  if (s.x === undefined || s.y === undefined) return out
  const { x, y } = s
  const titleVisible = workAreas.some(
    (a) => x + out.width - 100 > a.x && x + 100 < a.x + a.width && y >= a.y && y + 40 < a.y + a.height,
  )
  if (!titleVisible) {
    delete out.x
    delete out.y
  }
  return out
}

/** Loads and saves `window.json` in userData; follows a window's moves, resizes and fullscreen. */
export class WindowService {
  private readonly files: SaveFileService
  private state: WindowState = { ...DEFAULT_WINDOW }
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(userDataDir: string) {
    this.files = new SaveFileService(userDataDir, 2)
  }

  async load(workAreas: Rectangle[]): Promise<WindowState> {
    const { data } = await this.files.read('window').catch(() => ({ data: null }))
    this.state = fitToDisplays(sanitizeWindowState(data), workAreas)
    return { ...this.state }
  }

  /** Takes the window's current state (also right before quitting). */
  capture(win: BrowserWindow | null): void {
    if (!win || win.isDestroyed()) return
    const b = win.getNormalBounds()
    this.state = sanitizeWindowState({
      width: b.width,
      height: b.height,
      x: b.x,
      y: b.y,
      maximized: win.isMaximized(),
      fullscreen: win.isFullScreen(),
    })
  }

  track(win: BrowserWindow): void {
    const capture = () => this.capture(win)
    const later = () => {
      capture()
      clearTimeout(this.timer)
      this.timer = setTimeout(() => void this.save(), 1000)
    }
    for (const e of [
      'resize',
      'move',
      'maximize',
      'unmaximize',
      'enter-full-screen',
      'leave-full-screen',
    ] as const)
      win.on(e as 'resize', later)
    win.on('close', capture)
  }

  async save(): Promise<void> {
    clearTimeout(this.timer)
    this.timer = undefined
    await this.files.write('window', this.state).catch(() => undefined)
  }
}
