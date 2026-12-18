import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { browserStorage, createBrowserPlatform } from '../../src/platform/BrowserPlatform'
import { detectPlatform } from '../../src/platform/PlatformDetector'
import { APP_VERSION, platform } from '../../src/platform'

function memoryStorage(): Storage {
  const m = new Map<string, string>()
  return {
    get length() {
      return m.size
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  }
}

describe('browser platform storage', () => {
  it('reads, writes and removes through localStorage', () => {
    const ls = memoryStorage()
    const s = browserStorage(() => ls)
    expect(s.get('ftw.lang')).toBeNull()
    s.set('ftw.lang', 'fi')
    expect(ls.getItem('ftw.lang')).toBe('fi')
    expect(s.get('ftw.lang')).toBe('fi')
    s.remove('ftw.lang')
    expect(ls.getItem('ftw.lang')).toBeNull()
  })

  it('a missing storage reads null and ignores writes', () => {
    const s = browserStorage(() => undefined)
    expect(s.get('x')).toBeNull()
    expect(() => s.set('x', '1')).not.toThrow()
    expect(() => s.remove('x')).not.toThrow()
  })

  it('a throwing storage (private mode, quota) never throws to the game', () => {
    const boom = () => {
      throw new Error('denied')
    }
    const s = browserStorage(() => ({ ...memoryStorage(), getItem: boom, setItem: boom, removeItem: boom }))
    expect(s.get('x')).toBeNull()
    expect(() => s.set('x', '1')).not.toThrow()
    expect(() => s.remove('x')).not.toThrow()
  })

  it('without a DOM (node tests) the default platform is the browser one and still works', () => {
    expect(platform.kind).toBe('browser')
    expect(platform.storage.get('ftw.lang')).toBeNull()
    expect(platform.appInfo()).toEqual({ kind: 'browser', version: APP_VERSION })
    expect(createBrowserPlatform('1.2.3').appInfo().version).toBe('1.2.3')
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/)
  })
})

describe('platform detector', () => {
  it('desktop only when the preload bridge exists', () => {
    expect(detectPlatform({})).toBe('browser')
    expect(detectPlatform(undefined)).toBe('browser')
    expect(detectPlatform({ ftwDesktop: null })).toBe('browser')
    expect(detectPlatform({ ftwDesktop: 'yes' })).toBe('browser')
    expect(detectPlatform({ ftwDesktop: {} })).toBe('desktop')
    expect(detectPlatform()).toBe('browser')
  })
})

describe('deterministic code stays platform-free', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : [],
    )
  const forbidden = /from\s+['"](electron|node:[^'"]+|[^'"]*\/platform(\/[^'"]*)?)['"]|require\(/

  it.each(['src/simulation', 'src/ai'])('%s imports nothing from electron, node:* or src/platform', (dir) => {
    const offenders = files(dir).filter((f) => forbidden.test(readFileSync(f, 'utf8')))
    expect(offenders).toEqual([])
  })
})
