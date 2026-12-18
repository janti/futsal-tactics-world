import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { isSafeDocumentName, resolveInside } from '../security/pathValidation'
import { isPlainObject } from '../security/validatePayload'
import { BackupService } from './BackupService'

/** Every document on disk is wrapped in this envelope, so a future version can migrate it. */
export interface SaveEnvelope<T = unknown> {
  format: typeof SAVE_FORMAT
  version: number
  savedAt: string
  data: T
}

export const SAVE_FORMAT = 'futsal-tactics-world'
export const SAVE_VERSION = 1

export function wrap<T>(data: T, now = new Date()): SaveEnvelope<T> {
  return { format: SAVE_FORMAT, version: SAVE_VERSION, savedAt: now.toISOString(), data }
}

/** The envelope's data, or undefined when the text is not a valid envelope of a version we can read. */
export function unwrap(text: string): unknown {
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isPlainObject(v) || v.format !== SAVE_FORMAT) return undefined
  if (typeof v.version !== 'number' || v.version < 1 || v.version > SAVE_VERSION) return undefined
  return 'data' in v ? v.data : undefined
}

/** Writes `text` atomically: a temp file next to the target, then a rename over it. */
export async function writeFileAtomic(file: string, text: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tmp, text, 'utf8')
  await rename(tmp, file)
}

/**
 * Named JSON documents in one folder (`<dir>/<name>.json`), each in a versioned envelope, written
 * atomically with backups. A corrupt or unreadable document is replaced by its newest valid backup.
 */
export class SaveFileService {
  private readonly backups: BackupService
  /** Writes of one file run one after another. */
  private readonly queue = new Map<string, Promise<unknown>>()

  private readonly dir: string
  private readonly validate: (data: unknown) => boolean

  constructor(dir: string, keepBackups = 5, validate: (data: unknown) => boolean = () => true) {
    this.dir = dir
    this.validate = validate
    this.backups = new BackupService(path.join(dir, 'backups'), keepBackups)
  }

  private file(name: string): string {
    const f = isSafeDocumentName(name) ? resolveInside(this.dir, `${name}.json`) : null
    if (!f) throw new Error('Invalid document name')
    return f
  }

  private parse(text: string): unknown {
    const data = unwrap(text)
    return data !== undefined && this.validate(data) ? data : undefined
  }

  /** The document's data; `restored` when it came from a backup; null data when there is none. */
  async read(name: string): Promise<{ data: unknown; restored: boolean }> {
    const file = this.file(name)
    let text: string | null = null
    try {
      text = await readFile(file, 'utf8')
    } catch {
      /* missing or unreadable */
    }
    if (text !== null) {
      const data = this.parse(text)
      if (data !== undefined) return { data, restored: false }
    }
    const backup = await this.backups.newestValid(name, (t) => this.parse(t) !== undefined)
    if (backup === null) return { data: null, restored: false }
    // Put the good copy back in place; the corrupt file is kept aside for inspection.
    if (text !== null) await rename(file, `${file}.corrupt`).catch(() => undefined)
    await writeFileAtomic(file, backup).catch(() => undefined)
    return { data: this.parse(backup), restored: true }
  }

  async write(name: string, data: unknown): Promise<void> {
    const file = this.file(name)
    const run = async () => {
      await writeFileAtomic(file, JSON.stringify(wrap(data)))
      await this.backups.copy(name, file)
    }
    const prev = this.queue.get(file) ?? Promise.resolve()
    const next = prev.then(run, run)
    this.queue.set(file, next)
    try {
      await next
    } finally {
      if (this.queue.get(file) === next) this.queue.delete(file)
    }
  }
}
