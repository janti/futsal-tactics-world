import { CHANNELS } from '../bridgeTypes'
import { validateStorageChanges } from '../security/validatePayload'
import type { SettingsService } from '../services/SettingsService'
import { handle, type IpcContext } from './register'

/** Settings writes from the renderer: validated, then stored; resolves false when refused or failed. */
export function registerStorageHandlers(ctx: IpcContext, settings: SettingsService): void {
  handle(ctx, CHANNELS.writeStorage, async (_event, changes) => {
    const valid = validateStorageChanges(changes)
    if (!valid) {
      ctx.warn?.('storage write refused: invalid payload')
      return false
    }
    try {
      await settings.apply(valid)
      return true
    } catch (e) {
      ctx.warn?.('storage write failed', e)
      return false
    }
  })
}
