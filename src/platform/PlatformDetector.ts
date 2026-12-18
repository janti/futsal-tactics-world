import type { PlatformKind } from './PlatformTypes'

/** Desktop when the Electron preload exposed `window.ftwDesktop`, otherwise browser. */
export function detectPlatform(scope: object | undefined = globalThis): PlatformKind {
  const bridge = scope ? (scope as { ftwDesktop?: unknown }).ftwDesktop : undefined
  return typeof bridge === 'object' && bridge !== null ? 'desktop' : 'browser'
}
