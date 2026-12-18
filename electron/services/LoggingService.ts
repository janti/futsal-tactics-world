import { appendFile, mkdir, rename, rm, stat } from 'node:fs/promises'
import path from 'node:path'

export type LogLevel = 'info' | 'warn' | 'error'

/**
 * A small rotating log in `<userData>/logs/main.log` (`main.1.log` … older). Only fixed event names
 * and error types go in: never settings contents, file names the user picked, or the user's home path.
 */
export class LoggingService {
  private readonly file: string
  private readonly maxBytes: number
  private readonly keep: number
  private readonly home: string
  private queue: Promise<void> = Promise.resolve()

  constructor(userDataDir: string, options: { maxBytes?: number; keep?: number; home?: string } = {}) {
    this.file = path.join(userDataDir, 'logs', 'main.log')
    this.maxBytes = options.maxBytes ?? 512_000
    this.keep = options.keep ?? 3
    this.home = options.home ?? process.env.USERPROFILE ?? process.env.HOME ?? ''
  }

  /** Removes the home folder (and with it the user name) from a text. */
  scrub(text: string): string {
    let out = text.replace(/[\r\n]+/g, ' ').slice(0, 500)
    if (this.home) out = out.split(this.home).join('~')
    return out
  }

  log(level: LogLevel, event: string, detail?: unknown): Promise<void> {
    const d =
      detail instanceof Error
        ? ` ${detail.name}: ${detail.message}`
        : detail === undefined
          ? ''
          : ` ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`
    const line = `${new Date().toISOString()} ${level.toUpperCase()} ${this.scrub(event + d)}\n`
    this.queue = this.queue.then(() => this.write(line)).catch(() => undefined)
    return this.queue
  }

  info = (event: string, detail?: unknown) => this.log('info', event, detail)
  warn = (event: string, detail?: unknown) => this.log('warn', event, detail)
  error = (event: string, detail?: unknown) => this.log('error', event, detail)

  private async write(line: string): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true })
    const size = await stat(this.file).then(
      (s) => s.size,
      () => 0,
    )
    if (size + line.length > this.maxBytes) await this.rotate()
    await appendFile(this.file, line, 'utf8')
  }

  private async rotate(): Promise<void> {
    const name = (i: number) => (i === 0 ? this.file : this.file.replace(/\.log$/, `.${i}.log`))
    await rm(name(this.keep), { force: true })
    for (let i = this.keep - 1; i >= 0; i--) await rename(name(i), name(i + 1)).catch(() => undefined)
  }
}
