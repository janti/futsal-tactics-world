import path from 'node:path'

/**
 * Resolves `relative` inside `root`; null when the result would leave `root` (`..`, an absolute path,
 * a drive letter, NUL bytes). Every path the main process opens goes through here; no path from the
 * renderer is ever used as-is.
 */
export function resolveInside(root: string, relative: string): string | null {
  if (typeof relative !== 'string' || relative.includes('\0')) return null
  const base = path.resolve(root)
  const target = path.resolve(base, '.' + path.sep + relative.replace(/^[/\\]+/, ''))
  const rel = path.relative(base, target)
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null
  return target
}

/** A document name the save service accepts: letters, digits, `-` and `_`, 1-64 chars. */
export function isSafeDocumentName(name: unknown): name is string {
  return typeof name === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(name)
}
