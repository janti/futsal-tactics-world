import { validateSettingsMap } from '../security/validatePayload'
import { SaveFileService } from './SaveFileService'

/**
 * The game's key-value settings (`ftw.*`: language, controls, tactic slots, the running tournament, …)
 * in `<userData>/settings.json`. Loaded once before the window opens; the renderer keeps its own copy
 * and sends only changes.
 */
export class SettingsService {
  private readonly files: SaveFileService
  private values: Record<string, string> = {}
  private waiters: { resolve: () => void; reject: (e: unknown) => void }[] = []
  private timer: ReturnType<typeof setTimeout> | undefined
  /** True when the last load had to restore a backup. */
  restoredFromBackup = false

  private readonly delayMs: number

  constructor(userDataDir: string, keepBackups = 5, delayMs = 300) {
    this.delayMs = delayMs
    this.files = new SaveFileService(userDataDir, keepBackups, (d) => validateSettingsMap(d) !== null)
  }

  async load(): Promise<Record<string, string>> {
    const { data, restored } = await this.files.read('settings')
    this.values = validateSettingsMap(data) ?? {}
    this.restoredFromBackup = restored
    return this.snapshot()
  }

  snapshot(): Record<string, string> {
    return { ...this.values }
  }

  /**
   * Applies validated changes (null removes) at once in memory; the file is written `delayMs` later,
   * so a slider dragged across its range writes once. Resolves when that write is done.
   */
  apply(changes: Record<string, string | null>): Promise<void> {
    const next = { ...this.values }
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) delete next[k]
      else next[k] = v
    }
    this.values = next
    this.timer ??= setTimeout(() => void this.flush(), this.delayMs)
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }))
  }

  /** Writes pending changes now (also before quitting). */
  async flush(): Promise<void> {
    if (this.timer === undefined) return
    clearTimeout(this.timer)
    this.timer = undefined
    const waiters = this.waiters
    this.waiters = []
    try {
      await this.files.write('settings', this.values)
      for (const w of waiters) w.resolve()
    } catch (e) {
      for (const w of waiters) w.reject(e)
    }
  }
}
