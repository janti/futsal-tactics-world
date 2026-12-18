import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  LIMITS,
  validateExport,
  validateSettingsMap,
  validateStorageChanges,
} from '../../electron/security/validatePayload'
import { SaveFileService, unwrap, wrap } from '../../electron/services/SaveFileService'
import { SettingsService } from '../../electron/services/SettingsService'
import { LoggingService } from '../../electron/services/LoggingService'
import { desktopStorage } from '../../src/platform/DesktopPlatform'
import { browserStorage } from '../../src/platform/BrowserPlatform'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'ftw-unit-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('payload validation', () => {
  it('storage changes: ftw.* keys, string or null values, within limits', () => {
    expect(validateStorageChanges({ 'ftw.lang': 'fi', 'ftw.radar': null })).toEqual({
      'ftw.lang': 'fi',
      'ftw.radar': null,
    })
    for (const bad of [
      null,
      [],
      'x',
      {},
      { lang: 'fi' },
      { 'ftw.lang': 3 },
      { 'ftw.lang': { a: 1 } },
      { 'ftw.../x': 'a' },
      { 'ftw.big': 'x'.repeat(LIMITS.valueBytes + 1) },
      Object.fromEntries(Array.from({ length: LIMITS.keys + 1 }, (_, i) => [`ftw.k${i}`, '1'])),
      new Map([['ftw.lang', 'fi']]),
    ])
      expect(validateStorageChanges(bad)).toBeNull()
  })

  it('a settings map read from disk has no removals', () => {
    expect(validateSettingsMap({})).toEqual({})
    expect(validateSettingsMap({ 'ftw.lang': 'en' })).toEqual({ 'ftw.lang': 'en' })
    expect(validateSettingsMap({ 'ftw.lang': null })).toBeNull()
    expect(validateSettingsMap('x')).toBeNull()
  })

  it('exports: a plain .json name and JSON text', () => {
    expect(validateExport('ftw-settings.json', '{"a":1}')).toEqual({
      name: 'ftw-settings.json',
      json: '{"a":1}',
    })
    for (const [n, j] of [
      ['../x.json', '{}'],
      ['x.exe', '{}'],
      ['.json', '{}'],
      ['a/b.json', '{}'],
      ['x.json', 'not json'],
      ['x.json', ''],
      ['x.json', 5],
    ])
      expect(validateExport(n, j)).toBeNull()
  })
})

describe('save files', () => {
  it('envelope round trip; foreign or newer formats are refused', () => {
    const text = JSON.stringify(wrap({ a: 1 }, new Date('2026-12-18T00:00:00Z')))
    expect(JSON.parse(text)).toEqual({
      format: 'futsal-tactics-world',
      version: 1,
      savedAt: '2026-12-18T00:00:00.000Z',
      data: { a: 1 },
    })
    expect(unwrap(text)).toEqual({ a: 1 })
    expect(unwrap('{"format":"other","version":1,"data":1}')).toBeUndefined()
    expect(unwrap('{"format":"futsal-tactics-world","version":99,"data":1}')).toBeUndefined()
    expect(unwrap('{broken')).toBeUndefined()
  })

  it('writes atomically, keeps the last N backups, refuses unsafe names', async () => {
    const files = new SaveFileService(dir, 3)
    for (let i = 0; i < 6; i++) await files.write('doc', { i })
    expect(unwrap(readFileSync(join(dir, 'doc.json'), 'utf8'))).toEqual({ i: 5 })
    expect(readdirSync(join(dir, 'backups'))).toHaveLength(3)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
    await expect(files.write('../evil', {})).rejects.toThrow()
    await expect(files.read('a.b')).rejects.toThrow()
    expect(await files.read('missing')).toEqual({ data: null, restored: false })
  })

  it('a corrupt file is restored from the newest valid backup', async () => {
    const files = new SaveFileService(dir, 3)
    await files.write('doc', { v: 1 })
    await files.write('doc', { v: 2 })
    writeFileSync(join(dir, 'doc.json'), '{ half a fil')
    expect(await files.read('doc')).toEqual({ data: { v: 2 }, restored: true })
    expect(unwrap(readFileSync(join(dir, 'doc.json'), 'utf8'))).toEqual({ v: 2 })
    expect(readFileSync(join(dir, 'doc.json.corrupt'), 'utf8')).toBe('{ half a fil')
  })

  it('a corrupt newest backup is skipped', async () => {
    const files = new SaveFileService(dir, 3)
    await files.write('doc', { v: 1 })
    await files.write('doc', { v: 2 })
    const newest = readdirSync(join(dir, 'backups')).sort().at(-1)!
    writeFileSync(join(dir, 'backups', newest), 'garbage')
    writeFileSync(join(dir, 'doc.json'), '')
    expect((await files.read('doc')).data).toEqual({ v: 1 })
  })
})

describe('settings service', () => {
  it('changes are applied at once, written once after the delay, and survive a reload', async () => {
    const s = new SettingsService(dir, 5, 20)
    expect(await s.load()).toEqual({})
    const writes = [s.apply({ 'ftw.volume': '0.1' }), s.apply({ 'ftw.volume': '0.5', 'ftw.lang': 'fi' })]
    expect(s.snapshot()).toEqual({ 'ftw.volume': '0.5', 'ftw.lang': 'fi' })
    await Promise.all(writes)
    expect(readdirSync(join(dir, 'backups'))).toHaveLength(1)
    await s.apply({ 'ftw.lang': null })
    expect(await new SettingsService(dir).load()).toEqual({ 'ftw.volume': '0.5' })
  })

  it('flush writes a pending change at once; a corrupt settings file comes back from the backup', async () => {
    const s = new SettingsService(dir, 5, 60_000)
    await s.load()
    const w = s.apply({ 'ftw.lang': 'en' })
    await s.flush()
    await w
    const w2 = s.apply({ 'ftw.lang': 'fi' })
    await s.flush()
    await w2
    writeFileSync(join(dir, 'settings.json'), '{"format":"futsal-tactics-world","version":1,"data":{"x":1}}')
    const again = new SettingsService(dir)
    expect(await again.load()).toEqual({ 'ftw.lang': 'fi' })
    expect(again.restoredFromBackup).toBe(true)
  })
})

describe('desktop platform storage', () => {
  function memory(): { s: ReturnType<typeof browserStorage>; m: Map<string, string> } {
    const m = new Map<string, string>()
    return {
      m,
      s: {
        get: (k) => m.get(k) ?? null,
        set: (k, v) => void m.set(k, v),
        remove: (k) => void m.delete(k),
        keys: () => [...m.keys()],
      },
    }
  }

  it('reads the start-up snapshot, batches changes to the main process, mirrors them', async () => {
    const sent: Record<string, string | null>[] = []
    const bridge = { writeStorage: async (c: Record<string, string | null>) => (sent.push(c), true) }
    const mirror = memory()
    const st = desktopStorage(bridge, { 'ftw.lang': 'fi', 'ftw.radar': 'false' }, mirror.s, () => [])
    expect(st.get('ftw.lang')).toBe('fi')
    st.set('ftw.lang', 'en')
    st.set('ftw.volume', '0.3')
    st.remove('ftw.radar')
    st.remove('ftw.nothing')
    st.set('ftw.volume', '0.3')
    expect(st.get('ftw.lang')).toBe('en')
    expect(st.get('ftw.radar')).toBeNull()
    await Promise.resolve()
    expect(sent).toEqual([{ 'ftw.lang': 'en', 'ftw.volume': '0.3', 'ftw.radar': null }])
    expect(mirror.m.get('ftw.volume')).toBe('0.3')
  })

  it('with no settings file yet it adopts the profile localStorage once', async () => {
    const sent: Record<string, string | null>[] = []
    const mirror = memory()
    mirror.m.set('ftw.lang', 'fi')
    mirror.m.set('other', 'x')
    const st = desktopStorage({ writeStorage: async (c) => (sent.push(c), true) }, {}, mirror.s, () => [
      ...mirror.m.keys(),
    ])
    expect(st.get('ftw.lang')).toBe('fi')
    expect(st.get('other')).toBeNull()
    await Promise.resolve()
    expect(sent).toEqual([{ 'ftw.lang': 'fi' }])
  })

  it('a failed write never throws to the game', async () => {
    const st = desktopStorage(
      { writeStorage: () => Promise.reject(new Error('x')) },
      {},
      memory().s,
      () => [],
    )
    expect(() => st.set('ftw.lang', 'fi')).not.toThrow()
    await Promise.resolve()
    await Promise.resolve()
  })
})

describe('logging service', () => {
  it('writes lines, hides the home folder, rotates by size', async () => {
    const home = join(dir, 'Users', 'someone')
    const log = new LoggingService(dir, { maxBytes: 400, keep: 2, home })
    await log.info('start', { version: '0.1.0' })
    await log.error('failed', new Error(`cannot open ${home}\\x.json\nsecond line`))
    const text = readFileSync(join(dir, 'logs', 'main.log'), 'utf8')
    expect(text).toMatch(/INFO start {"version":"0.1.0"}/)
    expect(text).toContain('ERROR failed Error: cannot open ~')
    expect(text).not.toContain('someone')
    expect(text.trim().split('\n')).toHaveLength(2)
    for (let i = 0; i < 30; i++) await log.warn(`event ${i}`)
    const files = readdirSync(join(dir, 'logs')).sort()
    expect(files).toEqual(['main.1.log', 'main.2.log', 'main.log'])
    expect(readFileSync(join(dir, 'logs', 'main.log'), 'utf8')).toContain('event 29')
  })
})
