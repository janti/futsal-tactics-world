import type { PlatformServices, PlatformStorage } from './PlatformTypes'

/** `localStorage` behind the platform interface; a missing or failing storage behaves as before. */
export function browserStorage(
  getStorage: () => Storage | undefined = () => globalThis.localStorage,
): PlatformStorage {
  return {
    get(key) {
      try {
        return getStorage()?.getItem(key) ?? null
      } catch {
        return null
      }
    },
    set(key, value) {
      try {
        getStorage()?.setItem(key, value)
      } catch {
        /* storage full or unavailable: ignore, as before */
      }
    },
    remove(key) {
      try {
        getStorage()?.removeItem(key)
      } catch {
        /* ignore */
      }
    },
    keys() {
      try {
        const s = getStorage()
        if (!s) return []
        return Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => k !== null)
      } catch {
        return []
      }
    },
  }
}

export function createBrowserPlatform(version: string): PlatformServices {
  return {
    kind: 'browser',
    storage: browserStorage(),
    async exportFile(suggestedName, json) {
      const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }))
      const a = document.createElement('a')
      a.href = url
      a.download = suggestedName
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 0)
      return true
    },
    importFile() {
      return new Promise((resolve) => {
        const input = document.createElement('input')
        input.type = 'file'
        input.accept = 'application/json,.json'
        input.addEventListener('change', () => {
          const file = input.files?.[0]
          if (!file || file.size > 1_000_000) return resolve(null)
          file.text().then(resolve, () => resolve(null))
        })
        input.addEventListener('cancel', () => resolve(null))
        input.click()
      })
    },
    async setFullscreen(on) {
      try {
        if (on && !document.fullscreenElement) await document.documentElement.requestFullscreen()
        else if (!on && document.fullscreenElement) await document.exitFullscreen()
      } catch {
        /* refused by the browser */
      }
    },
    isFullscreen: () => typeof document !== 'undefined' && document.fullscreenElement !== null,
    onFullscreenChange(listener) {
      const fire = () => listener(document.fullscreenElement !== null)
      document.addEventListener('fullscreenchange', fire)
      return () => document.removeEventListener('fullscreenchange', fire)
    },
    appInfo: () => ({ kind: 'browser', version }),
  }
}
