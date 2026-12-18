# Desktop Edition: security

The game is local and offline: no network access, no accounts, no remote content. The baseline below
keeps the renderer as powerless as a web page and the main process as small as possible.
Design: `docs/DESKTOP_DESIGN.md`.

## Renderer (`electron/main.ts`, `webPreferences`)

- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `nodeIntegrationInWorker: false`
- `webSecurity: true`, `allowRunningInsecureContent: false`, `webviewTag: false`
- `devTools` only in an unpackaged app
- The page gets only `window.ftwDesktop` (`electron/preload.ts`): a fixed list of functions. `ipcRenderer`,
  Node and Electron objects are never exposed. `init()` works only once.

## Content and navigation

- The game is served from `app://game/` (`electron/protocol.ts`), not `file://`: GET only, our host only,
  every path resolved inside `dist/` (`resolveInside`), everything else 403 / 404.
- Every response carries the Content Security Policy of `electron/csp.ts`: `default-src 'self'`,
  `script-src 'self'` (no inline script, no eval), `object-src 'none'`, `base-uri 'none'`,
  `form-action 'none'`, `frame-src 'none'`; `style-src` allows inline styles (React `style` props);
  images, media and workers also `data:` / `blob:` (generated at run time).
- `setWindowOpenHandler` denies every new window; `will-navigate` and `will-redirect` are blocked for
  anything but `app://game` (and the Vite dev server origin in an unpackaged dev run); `<webview>` is
  refused.
- Every permission request and check (camera, microphone, notifications, geolocation, …) is denied.
- Single-instance lock: a second launch focuses the running window.

## IPC

- Every handler goes through `electron/ipc/register.ts`: the sender must be our own top-level frame
  with a trusted URL (`validateSender`), otherwise the call is rejected.
- Payloads are checked (`electron/security/validatePayload.ts`): plain JSON types only, size limits, key
  and value shapes; anything else is refused.
- Paths: the main process stores only inside `app.getPath('userData')`, by fixed file names or names
  checked by `isSafeDocumentName`, resolved with `resolveInside`. Export and import paths come only from
  the native save / open dialog result; no path is ever taken from the renderer.
- Writes are atomic (temp file + rename) with backups; a corrupt file is replaced by the newest valid
  backup instead of crashing.

## Logging

The log file in userData records start-up, errors and refused IPC calls, never settings contents,
tactic names, file paths outside userData or other personal data. Rotated by size.

## Known limits

- **No code signing** yet: Windows SmartScreen warns on first launch. See `DESKTOP_BUILD.md`.
- **No auto-update**: a new version is installed by running the new installer.
- `npm audit` (2026-12-18) reports ReDoS advisories in `glob`, `minimatch` and `semver` pulled in by
  `electron-builder`; they are build-time tools only, never shipped in the app or run on its input.
- macOS and Linux builds are configured but not built or tested.
