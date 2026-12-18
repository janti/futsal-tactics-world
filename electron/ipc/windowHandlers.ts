import type { BrowserWindow } from 'electron'
import { CHANNELS } from '../bridgeTypes'
import { handle, type IpcContext } from './register'

/** Fullscreen from the game, and the game told whenever fullscreen changes (F11, the OS). */
export function registerWindowHandlers(ctx: IpcContext, getWindow: () => BrowserWindow | null): void {
  handle(ctx, CHANNELS.setFullscreen, (_event, on) => {
    getWindow()?.setFullScreen(on === true)
  })
}

export function forwardFullscreenChanges(win: BrowserWindow): void {
  const send = () => {
    if (!win.isDestroyed()) win.webContents.send(CHANNELS.fullscreenChanged, win.isFullScreen())
  }
  win.on('enter-full-screen', send)
  win.on('leave-full-screen', send)
}
