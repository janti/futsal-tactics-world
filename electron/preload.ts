import { contextBridge, ipcRenderer } from 'electron'
import type { CHANNELS, DesktopBridge, DesktopInit } from './bridgeTypes'

// A sandboxed preload cannot require our own modules: the channel names are repeated here and
// `satisfies` keeps them identical to `CHANNELS`.
const C = {
  init: 'ftw:init',
  writeStorage: 'ftw:storage:write',
  exportFile: 'ftw:file:export',
  importFile: 'ftw:file:import',
  setFullscreen: 'ftw:window:set-fullscreen',
  fullscreenChanged: 'ftw:window:fullscreen-changed',
  quit: 'ftw:app:quit',
} as const satisfies typeof CHANNELS

let initDone = false

// Only these functions reach the page; `ipcRenderer` itself is never exposed.
const bridge: DesktopBridge = {
  init() {
    if (initDone) throw new Error('ftwDesktop.init() may be called once')
    initDone = true
    return ipcRenderer.sendSync(C.init) as DesktopInit
  },
  writeStorage: (changes) => ipcRenderer.invoke(C.writeStorage, changes),
  exportFile: (suggestedName, json) => ipcRenderer.invoke(C.exportFile, suggestedName, json),
  importFile: () => ipcRenderer.invoke(C.importFile),
  setFullscreen: (on) => ipcRenderer.invoke(C.setFullscreen, on === true),
  onFullscreenChange(listener) {
    ipcRenderer.on(C.fullscreenChanged, (_event, on: unknown) => listener(on === true))
  },
  quit: () => ipcRenderer.send(C.quit),
}

contextBridge.exposeInMainWorld('ftwDesktop', bridge)
