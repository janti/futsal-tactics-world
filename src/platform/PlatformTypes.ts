/**
 * Platform services: the only place where the game touches what differs between the Browser Edition
 * and the Desktop Edition (storage, files, window, app info). Game code (`src/simulation`, `src/ai`)
 * never imports this; UI code uses it through `platform` from `src/platform`.
 */

export type PlatformKind = 'browser' | 'desktop'

/** Synchronous key-value storage, so `store.ts` keeps its synchronous reads at start-up. */
export interface PlatformStorage {
  /** The stored string, or null when missing or storage is unavailable. Never throws. */
  get(key: string): string | null
  /** Stores a string. Never throws; a failed write is ignored as before. */
  set(key: string, value: string): void
  /** Removes a key. Never throws. */
  remove(key: string): void
  /** All stored keys (for export). Never throws. */
  keys(): string[]
}

export interface AppInfo {
  kind: PlatformKind
  version: string
}

export interface PlatformServices {
  kind: PlatformKind
  storage: PlatformStorage
  /** Saves a JSON document: a download in the browser, a native save dialog on the desktop. */
  exportFile(suggestedName: string, json: string): Promise<boolean>
  /** Lets the user pick a JSON document; null when cancelled or unreadable. */
  importFile(): Promise<string | null>
  setFullscreen(on: boolean): Promise<void>
  isFullscreen(): boolean
  /** Calls `listener` whenever fullscreen changes; returns the unsubscribe function. */
  onFullscreenChange(listener: (on: boolean) => void): () => void
  /** Quits the application; only the desktop edition has it. */
  quit?(): void
  appInfo(): AppInfo
}
