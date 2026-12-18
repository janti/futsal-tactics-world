import { describe, expect, it } from 'vitest'
import { DEFAULT_WINDOW, fitToDisplays, sanitizeWindowState } from '../../electron/services/WindowService'
import type { PlatformStorage } from '../../src/platform'
import {
  applySettingsImport,
  buildSettingsExport,
  exportFileName,
  parseSettingsImport,
} from '../../src/platform/settingsTransfer'

function memory(entries: Record<string, string>): PlatformStorage & { m: Map<string, string> } {
  const m = new Map(Object.entries(entries))
  return {
    m,
    get: (k) => m.get(k) ?? null,
    set: (k, v) => void m.set(k, v),
    remove: (k) => void m.delete(k),
    keys: () => [...m.keys()],
  }
}

describe('settings export / import', () => {
  it('round trip of every ftw.* key; other keys stay out', () => {
    const src = memory({
      'ftw.lang': 'fi',
      'ftw.tacticSlots': '[null]',
      'ftw.tournament': '{"a":1}',
      other: 'x',
    })
    const text = buildSettingsExport(src, '1.2.3', new Date('2026-12-18T10:00:00Z'))
    const parsed = JSON.parse(text)
    expect(parsed.format).toBe('futsal-tactics-world-settings')
    expect(parsed.appVersion).toBe('1.2.3')
    expect(Object.keys(parsed.data)).toEqual(['ftw.lang', 'ftw.tacticSlots', 'ftw.tournament'])

    const dst = memory({ 'ftw.lang': 'en', 'ftw.radar': 'false', keep: 'me' })
    const r = parseSettingsImport(text)
    expect(r.ok).toBe(true)
    if (r.ok) applySettingsImport(dst, r.data)
    expect(Object.fromEntries(dst.m)).toEqual({
      'ftw.lang': 'fi',
      'ftw.tacticSlots': '[null]',
      'ftw.tournament': '{"a":1}',
      keep: 'me',
    })
  })

  it('invalid files are refused with a reason', () => {
    const ok = { format: 'futsal-tactics-world-settings', version: 1, data: { 'ftw.lang': 'fi' } }
    expect(parseSettingsImport(JSON.stringify(ok)).ok).toBe(true)
    const bad = (o: unknown) => parseSettingsImport(typeof o === 'string' ? o : JSON.stringify(o))
    expect(bad({ ...ok, version: 2 })).toEqual({ ok: false, reason: 'version' })
    for (const o of [
      'not json',
      '[]',
      { ...ok, format: 'x' },
      { ...ok, version: 0 },
      { ...ok, data: [] },
      { ...ok, data: { lang: 'fi' } },
      { ...ok, data: { 'ftw.lang': 1 } },
      { format: 'futsal-tactics-world', version: 1, data: {} },
    ])
      expect(bad(o)).toEqual({ ok: false, reason: 'invalid' })
  })

  it('file name', () => {
    expect(exportFileName(new Date('2026-12-18T10:00:00Z'))).toBe(
      'futsal-tactics-world-settings-2026-12-18.json',
    )
  })
})

describe('window state', () => {
  const screen = { x: 0, y: 0, width: 1920, height: 1040 }

  it('sanitises stored values', () => {
    expect(sanitizeWindowState(null)).toEqual(DEFAULT_WINDOW)
    expect(sanitizeWindowState({ width: 'x', height: 10, maximized: 1 })).toEqual(DEFAULT_WINDOW)
    expect(
      sanitizeWindowState({ width: 1000, height: 600, x: 10, y: 20, maximized: true, fullscreen: true }),
    ).toEqual({
      width: 1000,
      height: 600,
      x: 10,
      y: 20,
      maximized: true,
      fullscreen: true,
    })
    expect(sanitizeWindowState({ width: 1000, height: 600, x: 10 })).not.toHaveProperty('x')
  })

  it('keeps a visible position, drops one on a monitor that is gone, fits the size', () => {
    const s = { ...DEFAULT_WINDOW, x: 100, y: 50 }
    expect(fitToDisplays(s, [screen])).toEqual(s)
    expect(fitToDisplays({ ...s, x: 2500 }, [screen])).not.toHaveProperty('x')
    expect(fitToDisplays({ ...s, x: 2500 }, [screen, { x: 1920, y: 0, width: 1920, height: 1040 }]).x).toBe(
      2500,
    )
    expect(fitToDisplays({ ...s, width: 4000, height: 3000 }, [screen])).toMatchObject({
      width: 1920,
      height: 1040,
    })
    expect(fitToDisplays(s, [])).toEqual(s)
  })
})
