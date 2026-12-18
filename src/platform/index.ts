import type { DesktopBridge } from '../../electron/bridgeTypes'
import { createBrowserPlatform } from './BrowserPlatform'
import { createDesktopPlatform } from './DesktopPlatform'
import { detectPlatform } from './PlatformDetector'
import type { PlatformServices } from './PlatformTypes'

export type { AppInfo, PlatformKind, PlatformServices, PlatformStorage } from './PlatformTypes'

/** The game's version (from `package.json`, set by Vite). */
export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0'

/** The platform services of this edition, chosen once at start-up. */
export const platform: PlatformServices =
  detectPlatform() === 'desktop'
    ? createDesktopPlatform((globalThis as unknown as { ftwDesktop: DesktopBridge }).ftwDesktop)
    : createBrowserPlatform(APP_VERSION)
