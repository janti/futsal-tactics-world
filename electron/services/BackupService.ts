import { copyFile, mkdir, readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'

/**
 * Keeps the last `keep` copies of each document (`<dir>/<name>.<n>.json`, newest highest) and finds the
 * newest valid one when the document itself is corrupt.
 */
export class BackupService {
  private counter = 0
  private readonly dir: string
  private readonly keep: number

  constructor(dir: string, keep: number) {
    this.dir = dir
    this.keep = keep
  }

  private async list(name: string): Promise<string[]> {
    let files: string[]
    try {
      files = await readdir(this.dir)
    } catch {
      return []
    }
    const re = new RegExp(`^${name}\\.(\\d+)\\.json$`)
    return files
      .map((f) => ({ f, n: Number(re.exec(f)?.[1]) }))
      .filter((x) => Number.isFinite(x.n))
      .sort((a, b) => b.n - a.n)
      .map((x) => path.join(this.dir, x.f))
  }

  /** Copies the freshly written `file` as the newest backup and drops the oldest beyond `keep`. */
  async copy(name: string, file: string): Promise<void> {
    await mkdir(this.dir, { recursive: true })
    const existing = await this.list(name)
    const newest = existing.length ? Number(/\.(\d+)\.json$/.exec(existing[0]!)?.[1]) : 0
    const n = Math.max(Date.now() * 100 + (this.counter++ % 100), newest + 1)
    await copyFile(file, path.join(this.dir, `${name}.${n}.json`))
    for (const old of (await this.list(name)).slice(this.keep)) await rm(old, { force: true })
  }

  /** The text of the newest backup that passes `isValid`, or null. */
  async newestValid(name: string, isValid: (text: string) => boolean): Promise<string | null> {
    for (const f of await this.list(name)) {
      try {
        const text = await readFile(f, 'utf8')
        if (isValid(text)) return text
      } catch {
        /* try the next one */
      }
    }
    return null
  }
}
