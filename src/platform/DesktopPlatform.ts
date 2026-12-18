import type { DesktopBridge } from '../../electron/bridgeTypes'
import { browserStorage } from './BrowserPlatform'
import type { PlatformServices, PlatformStorage } from './PlatformTypes'

/**
 * Desktop storage: an in-memory map loaded once from the settings file (through the preload), every
 * change sent to the main process (which writes the file, debounced, with backups) and mirrored in
 * `localStorage`, so a failed file write loses nothing.
 */
export function desktopStorage(
  bridge: Pick<DesktopBridge, 'writeStorage'>,
  initial: Record<string, string>,
  mirror: PlatformStorage = browserStorage(),
  mirrorKeys: () => string[] = () => localStorageKeys(),
): PlatformStorage {
  const map = new Map(Object.entries(initial))
  let pending: Record<string, string | null> = {}
  let queued = false
  const send = () => {
    queued = false
    const changes = pending
    pending = {}
    void bridge.writeStorage(changes).catch(() => false)
  }
  const change = (key: string, value: string | null) => {
    pending[key] = value
    if (!queued) {
      queued = true
      queueMicrotask(send)
    }
  }
  // First desktop start (no settings file yet): adopt what this profile's localStorage already has.
  if (map.size === 0) {
    for (const k of mirrorKeys()) {
      const v = k.startsWith('ftw.') ? mirror.get(k) : null
      if (v !== null) {
        map.set(k, v)
        change(k, v)
      }
    }
  }
  return {
    get: (key) => map.get(key) ?? null,
    set(key, value) {
      if (map.get(key) === value) return
      map.set(key, value)
      mirror.set(key, value)
      change(key, value)
    },
    remove(key) {
      if (!map.has(key)) return
      map.delete(key)
      mirror.remove(key)
      change(key, null)
    },
  }
}

function localStorageKeys(): string[] {
  try {
    const ls = globalThis.localStorage
    return ls ? Array.from({ length: ls.length }, (_, i) => ls.key(i)).filter((k): k is string => !!k) : []
  } catch {
    return []
  }
}

export function createDesktopPlatform(bridge: DesktopBridge): PlatformServices {
  const init = bridge.init()
  let fullscreen = init.fullscreen
  bridge.onFullscreenChange((on) => (fullscreen = on))
  return {
    kind: 'desktop',
    storage: desktopStorage(bridge, init.storage),
    exportFile: (name, json) => bridge.exportFile(name, json),
    importFile: () => bridge.importFile(),
    setFullscreen: (on) => bridge.setFullscreen(on),
    isFullscreen: () => fullscreen,
    quit: () => bridge.quit(),
    appInfo: () => ({ kind: 'desktop', version: init.version }),
  }
}
