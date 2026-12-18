/** Checks of everything the renderer sends over IPC. A failed check refuses the whole call. */

export const LIMITS = {
  /** One stored value (the running tournament is the largest, tens of kB). */
  valueBytes: 1_000_000,
  /** All settings together, and one exported / imported file. */
  totalBytes: 4_000_000,
  keys: 200,
} as const

const KEY = /^ftw\.[A-Za-z0-9._-]{1,64}$/
const EXPORT_NAME = /^[A-Za-z0-9 _.-]{1,80}\.json$/

export function isPlainObject(v: unknown): v is Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  const proto = Object.getPrototypeOf(v)
  return proto === Object.prototype || proto === null
}

/** `writeStorage` changes: `{ 'ftw.<name>': string | null }`, within the limits. */
export function validateStorageChanges(v: unknown): Record<string, string | null> | null {
  if (!isPlainObject(v)) return null
  const entries = Object.entries(v)
  if (entries.length === 0 || entries.length > LIMITS.keys) return null
  let total = 0
  for (const [k, value] of entries) {
    if (!KEY.test(k)) return null
    if (value === null) continue
    if (typeof value !== 'string' || value.length > LIMITS.valueBytes) return null
    total += value.length
  }
  return total <= LIMITS.totalBytes ? (v as Record<string, string | null>) : null
}

/** A stored settings map read back from disk: same shape, removals not allowed. */
export function validateSettingsMap(v: unknown): Record<string, string> | null {
  if (!isPlainObject(v)) return null
  if (Object.keys(v).length === 0) return {}
  const checked = validateStorageChanges(v)
  if (!checked || Object.values(checked).some((x) => x === null)) return null
  return checked as Record<string, string>
}

/** An export: a plain file name ending in .json and a JSON text within the size limit. */
export function validateExport(name: unknown, json: unknown): { name: string; json: string } | null {
  if (typeof name !== 'string' || !EXPORT_NAME.test(name) || name.startsWith('.')) return null
  if (typeof json !== 'string' || json.length === 0 || json.length > LIMITS.totalBytes) return null
  try {
    JSON.parse(json)
  } catch {
    return null
  }
  return { name, json }
}
