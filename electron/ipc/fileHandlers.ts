import { app, dialog, type BrowserWindow } from 'electron'
import { readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { CHANNELS } from '../bridgeTypes'
import { LIMITS, validateExport } from '../security/validatePayload'
import { handle, type IpcContext } from './register'

/**
 * Export / import through the native dialogs. The renderer suggests only a plain file name; the path
 * written or read is always the one the user picked in the dialog.
 */
export function registerFileHandlers(ctx: IpcContext, getWindow: () => BrowserWindow | null): void {
  handle(ctx, CHANNELS.exportFile, async (_event, name, json) => {
    const valid = validateExport(name, json)
    const win = getWindow()
    if (!valid || !win) return false
    const result = await dialog.showSaveDialog(win, {
      defaultPath: path.join(app.getPath('documents'), valid.name),
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    })
    if (result.canceled || !result.filePath) return false
    try {
      await writeFile(result.filePath, valid.json, 'utf8')
      return true
    } catch {
      return false
    }
  })

  handle(ctx, CHANNELS.importFile, async () => {
    const win = getWindow()
    if (!win) return null
    const result = await dialog.showOpenDialog(win, {
      filters: [{ name: 'JSON', extensions: ['json'] }],
      properties: ['openFile'],
    })
    const file = result.filePaths[0]
    if (result.canceled || !file) return null
    try {
      const info = await stat(file)
      if (!info.isFile() || info.size > LIMITS.totalBytes) return null
      return await readFile(file, 'utf8')
    } catch {
      return null
    }
  })
}
