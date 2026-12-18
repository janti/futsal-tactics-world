import { app, type BrowserWindow } from 'electron'
import type { DesktopInit } from '../bridgeTypes'
import { CHANNELS } from '../bridgeTypes'
import type { SettingsService } from '../services/SettingsService'
import { on, type IpcContext } from './register'

/** Start-up snapshot and Quit. */
export function registerSystemHandlers(
  ctx: IpcContext,
  settings: SettingsService,
  getWindow: () => BrowserWindow | null,
): void {
  on(ctx, CHANNELS.init, (event) => {
    const init: DesktopInit = {
      version: app.getVersion(),
      os: process.platform,
      storage: settings.snapshot(),
      fullscreen: getWindow()?.isFullScreen() ?? false,
    }
    event.returnValue = init
  })
  on(ctx, CHANNELS.quit, () => app.quit())
}
