import type { PlatformStorage } from './PlatformTypes'

/**
 * Export / import of the game's stored data (every `ftw.*` key: settings, controls, tactic slots,
 * quick-match setup, the running tournament) as one JSON file. Same format in both editions.
 */
export const EXPORT_FORMAT = 'futsal-tactics-world-settings'
export const EXPORT_VERSION = 1
const KEY = /^ftw\.[A-Za-z0-9._-]{1,64}$/
const MAX_BYTES = 4_000_000

export interface SettingsExport {
  format: typeof EXPORT_FORMAT
  version: number
  exportedAt: string
  appVersion: string
  data: Record<string, string>
}

export function buildSettingsExport(storage: PlatformStorage, appVersion: string, now = new Date()): string {
  const data: Record<string, string> = {}
  for (const k of storage
    .keys()
    .filter((k) => KEY.test(k))
    .sort()) {
    const v = storage.get(k)
    if (v !== null) data[k] = v
  }
  const out: SettingsExport = {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now.toISOString(),
    appVersion,
    data,
  }
  return JSON.stringify(out, null, 2)
}

export type ImportResult =
  { ok: true; data: Record<string, string> } | { ok: false; reason: 'invalid' | 'version' }

/** Checks an imported file; only `ftw.*` string values of a known format version are taken. */
export function parseSettingsImport(text: string): ImportResult {
  if (text.length > MAX_BYTES) return { ok: false, reason: 'invalid' }
  let v: unknown
  try {
    v = JSON.parse(text)
  } catch {
    return { ok: false, reason: 'invalid' }
  }
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return { ok: false, reason: 'invalid' }
  const o = v as Partial<SettingsExport>
  if (o.format !== EXPORT_FORMAT) return { ok: false, reason: 'invalid' }
  if (typeof o.version !== 'number' || o.version < 1) return { ok: false, reason: 'invalid' }
  if (o.version > EXPORT_VERSION) return { ok: false, reason: 'version' }
  const d = o.data
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return { ok: false, reason: 'invalid' }
  const data: Record<string, string> = {}
  for (const [k, val] of Object.entries(d)) {
    if (!KEY.test(k) || typeof val !== 'string') return { ok: false, reason: 'invalid' }
    data[k] = val
  }
  return { ok: true, data }
}

/** Replaces every stored `ftw.*` key with the imported ones (the caller reloads the game). */
export function applySettingsImport(storage: PlatformStorage, data: Record<string, string>): void {
  for (const k of storage.keys()) if (KEY.test(k) && !(k in data)) storage.remove(k)
  for (const [k, v] of Object.entries(data)) storage.set(k, v)
}

export function exportFileName(now = new Date()): string {
  return `futsal-tactics-world-settings-${now.toISOString().slice(0, 10)}.json`
}
