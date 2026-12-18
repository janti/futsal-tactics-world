import { ipcMain, type IpcMainEvent, type IpcMainInvokeEvent } from 'electron'
import { validateSender } from '../security/validateSender'

/** The Vite dev server URL in development (`desktop:dev`), undefined in a built app. */
export interface IpcContext {
  devServerUrl?: string
  /** Records refused calls (the channel only). */
  warn?: (event: string, detail?: unknown) => void
}

/** `ipcMain.handle` that answers only our own top-level frame. */
export function handle(
  ctx: IpcContext,
  channel: string,
  fn: (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown,
): void {
  ipcMain.handle(channel, (event, ...args) => {
    if (!validateSender(event.senderFrame, ctx.devServerUrl)) {
      ctx.warn?.('ipc sender rejected', channel)
      throw new Error('IPC sender rejected')
    }
    return fn(event, ...args)
  })
}

/** `ipcMain.on` (fire-and-forget or `sendSync`) that ignores any other sender. */
export function on(
  ctx: IpcContext,
  channel: string,
  fn: (event: IpcMainEvent, ...args: unknown[]) => void,
): void {
  ipcMain.on(channel, (event, ...args) => {
    if (!validateSender(event.senderFrame, ctx.devServerUrl)) {
      ctx.warn?.('ipc sender rejected', channel)
      event.returnValue = null
      return
    }
    fn(event, ...args)
  })
}
