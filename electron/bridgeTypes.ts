/**
 * The API the preload exposes as `window.ftwDesktop`. Types only: the renderer (`src/platform`) and
 * the preload both use them, so the two sides cannot drift apart.
 */

export interface DesktopInit {
  version: string
  /** `process.platform` of the main process (win32, darwin, linux). */
  os: string
  /** The stored key-value settings, read once at start-up. */
  storage: Record<string, string>
  fullscreen: boolean
}

export interface DesktopBridge {
  /** Synchronous, called once at start-up before the stores load. */
  init(): DesktopInit
  /** Writes changed keys (null removes a key); resolves false when the write failed. */
  writeStorage(changes: Record<string, string | null>): Promise<boolean>
  /** Native save dialog; false when cancelled or failed. */
  exportFile(suggestedName: string, json: string): Promise<boolean>
  /** Native open dialog; the file's text, or null when cancelled, too large or unreadable. */
  importFile(): Promise<string | null>
  setFullscreen(on: boolean): Promise<void>
  /** Called whenever the window enters or leaves fullscreen (F11, the OS, the game). */
  onFullscreenChange(listener: (on: boolean) => void): void
  quit(): void
}

/** IPC channel names; the main process handles only these. */
export const CHANNELS = {
  init: 'ftw:init',
  writeStorage: 'ftw:storage:write',
  exportFile: 'ftw:file:export',
  importFile: 'ftw:file:import',
  setFullscreen: 'ftw:window:set-fullscreen',
  fullscreenChanged: 'ftw:window:fullscreen-changed',
  quit: 'ftw:app:quit',
} as const
