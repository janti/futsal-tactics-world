/** The origin the packaged game is served from (`app://game/index.html`). */
export const APP_SCHEME = 'app'
export const APP_HOST = 'game'
export const APP_ORIGIN = `${APP_SCHEME}://${APP_HOST}`

/** True for a URL of our own game: `app://game/…`, or the Vite dev server in development. */
export function isTrustedUrl(url: string | undefined, devServerUrl?: string): boolean {
  if (!url) return false
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol === `${APP_SCHEME}:` && u.host === APP_HOST) return true
  if (devServerUrl) {
    try {
      return u.origin === new URL(devServerUrl).origin
    } catch {
      return false
    }
  }
  return false
}

/** An IPC message is accepted only from our own top-level frame. */
export function validateSender(
  frame: { url: string; parent: unknown } | null | undefined,
  devServerUrl?: string,
): boolean {
  return !!frame && frame.parent === null && isTrustedUrl(frame.url, devServerUrl)
}
