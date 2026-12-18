# FUTSAL TACTICS WORLD — M10a: Desktop Edition (Electron)

Act as a senior TypeScript developer, Electron architect, build engineer and security engineer. Add an
installable, offline **Desktop Edition** beside the existing **Browser Edition**. Both run the same game
code. Do not restart, rewrite or fork the game; the browser edition keeps working exactly as today.

This is the first part of **M10** ("performance, compatibility, accessibility, localisation review,
offline, deployment" in `ROADMAP.md`). It is done ahead of M8 game modes and M9 career at the user's
request; it does not add a new numbered milestone. Keep unfinished gameplay in its own tasks.

Source spec: the user's "Desktop Edition – complete implementation milestone" (sections 1-8 received;
the rest of the spec was cut off and is to be added here when the user pastes it).

---

## 1. Where the project is (do not contradict this)

- Stack: TypeScript 7, Vite 8, React 19, Three.js 0.187, Zustand 5, Vitest 5, Playwright 1.65, oxlint,
  prettier. Package manager **npm** (`package-lock.json`). Node 24 locally.
- `vite.config.ts` already builds with `base: './'`, so `dist/` loads from any path.
- No backend, no accounts, no network needed: the game is already offline-capable once loaded.
- Folders that exist: `src/ai app audio camera core data input lab localization physics rendering rules
  simulation ui`. There is **no** `src/platform`, no `electron/`, no `build/`.
- Persistence today is **only** `localStorage` in `src/ui/store.ts` (language, camera, controls, keys,
  volume, graphics, radar, player scale, presentation, quick-match setup, tactic slots).
- Replays are in-memory (the last 15 s and goals) — no replay files.
- **Not implemented** (do not build or fake them here): career / manager, national teams, a player
  database editor, save games, IndexedDB (planned for M9). The desktop save service is generic so M9 can
  plug into it later; today it handles the data that really exists: settings and tactic slots.

Update 2026-12-18 (D1): since this section was written the game gained national teams and tournaments
(kept in `localStorage` by `src/ui/tournamentStore.ts`, key `ftw.tournament`), training mode and spectator
mode. Persistence is still `localStorage` only; the platform storage covers the tournament store as well,
and export / import (D4) includes the running tournament.

## 2. Rules that keep holding

- `src/simulation` and `src/ai` stay deterministic and platform-free: no Electron, Node or DOM imports.
  Platform code lives only in `src/platform/` (renderer side) and `electron/` (main / preload).
- No gameplay difference between editions. Same seeds give the same match in both.
- No new storage system or state manager: the platform layer sits **under** `store.ts`, which keeps its
  keys and its Zustand state.
- Every UI text in `en.ts` and `fi.ts`. Commit only when the user asks.

## 3. Architecture

Renderer side (`src/platform/`):

- `PlatformTypes.ts` — `PlatformServices` interface: `kind: 'browser' | 'desktop'`, `storage`
  (sync `get/set/remove` key-value, so `store.ts` keeps its synchronous reads), `exportFile(name, json)`,
  `importFile(): Promise<string | null>`, `setFullscreen(on)`, `isFullscreen()`, `quit?()`, `appInfo()`.
- `BrowserPlatform.ts` — wraps today's `localStorage`, `<a download>` / `<input type=file>`,
  Fullscreen API. Behaviour identical to today.
- `DesktopPlatform.ts` — uses only `window.ftwDesktop` (from the preload). Storage: an in-memory map
  loaded once at startup from the settings file, writes debounced to the main process (localStorage is
  still mirrored so nothing is lost if the file write fails).
- `PlatformDetector.ts` — picks desktop when `window.ftwDesktop` exists, otherwise browser.
- `store.ts` replaces direct `localStorage` calls with `platform.storage`; no other behaviour change.

Main side (`electron/`, its own `tsconfig.electron.json`, output `dist-electron/`):

- `main.ts` — single-instance lock, one `BrowserWindow`, lifecycle, minimal native menu (no DevTools in
  packaged builds), loads the built `dist/` through a custom `app://` protocol (not `file://`), dev mode
  loads the Vite dev server URL.
- `preload.ts` — `contextBridge.exposeInMainWorld('ftwDesktop', …)` with a small, typed, allow-listed
  API. Never expose `ipcRenderer` itself.
- `ipc/` — `windowHandlers`, `storageHandlers`, `fileHandlers`, `systemHandlers`.
- `services/` — `SettingsService` (JSON in `app.getPath('userData')`, atomic write: temp file + rename),
  `SaveFileService` (generic named JSON documents, versioned envelope `{format, version, savedAt, data}`),
  `BackupService` (keeps the last N copies on every write, restores the newest valid one if a file is
  corrupt), `WindowService` (remembers size, position, maximised, fullscreen; F11 toggles fullscreen),
  `LoggingService` (rotating log file in userData, no personal data).
- `security/` — `validateSender` (only our `app://` origin), `validatePayload` (size limit, JSON shape,
  plain types), `pathValidation` (all paths resolved inside userData; dialog paths only from the native
  dialog result; no path ever taken from the renderer as-is).
- Async `fs/promises` only; the main process never runs the simulation.

Security baseline: `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`,
`webSecurity: true`, strict CSP, `setWindowOpenHandler` → deny, block `will-navigate` away from `app://`,
deny all permission requests, no remote content. Document it in `docs/DESKTOP_SECURITY.md`.

## 4. Features of the desktop edition (only what exists in the game)

- Launches straight from the OS, offline, no Node or Electron install needed.
- Settings and tactic slots stored in userData, with backups.
- Export / import settings and tactic slots through native dialogs (browser edition: download / file
  picker through the same interface). Invalid files are refused with a translated message.
- Window state remembered; fullscreen toggle; "Quit" in the main menu only in the desktop edition.
- Main menu shows the edition and version (both editions).

## 5. Build and packaging

- Dev dependencies: `electron` and `electron-builder`, versions that support Node 24 and each other;
  check the lockfile, pin exact versions like the rest of `package.json`.
- Scripts: `desktop:dev` (Vite dev server + Electron), `desktop:build` (vite build + electron tsc),
  `desktop:dist:win` (NSIS installer + portable, x64), `desktop:dist:mac`, `desktop:dist:linux`
  (AppImage + deb) — config only.
- `electron-builder.yml`: appId, product name "Futsal Tactics World", icons in `build/icons/`, output to
  `release/` (add to `.gitignore`), no auto-update, no code signing yet (document how to add it).
- **Windows 11 x64 is the only platform validated now.** macOS / Linux configs are prepared but must be
  reported as "not built / not tested" until they really are.
- `docs/DESKTOP_BUILD.md` (commands, OS requirements, signing notes), `docs/DESKTOP_DESIGN.md`
  (architecture above, decisions), `docs/DESKTOP_SECURITY.md`. Add a short section to `README.md` and
  `ARCHITECTURE.md`; keep everything already there.

## 6. Tests

- Unit (`tests/unit/`): `pathValidation`, `validatePayload`, save envelope + backup restore (with a temp
  dir), `BrowserPlatform` storage, `PlatformDetector`.
- A test that `src/simulation` and `src/ai` import nothing from `electron`, `node:*` or `src/platform`.
- Desktop smoke (`tests/desktop/`, Playwright `_electron`): the built app starts, the main menu shows,
  a quick match starts, a setting survives a restart. Separate script `test:desktop`; not part of
  `test:e2e`.
- All existing tests, `tsc -b --noEmit`, oxlint and the browser e2e tests stay green.

## 7. Tasks (one per session, tick in `PROGRESS.md`)

- [ ] D1 Platform layer: `src/platform/*`, `store.ts` through `platform.storage`, unit tests. No
      Electron yet; browser behaviour unchanged (e2e green).
- [ ] D2 Electron shell: `electron/main.ts`, `preload.ts`, `app://` protocol, security baseline,
      `desktop:dev` and `desktop:build`; `DESKTOP_DESIGN.md`, `DESKTOP_SECURITY.md`.
- [ ] D3 Desktop storage: `SettingsService`, `SaveFileService`, `BackupService`, `DesktopPlatform`,
      payload and path validation with tests.
- [ ] D4 Files and window: export / import of settings and tactic slots in both editions, window state,
      fullscreen, Quit, edition + version in the menu (en / fi).
- [ ] D5 Packaging: icons, `electron-builder.yml`, Windows NSIS + portable built and launched on this
      machine; mac / linux configs; `DESKTOP_BUILD.md`, README.
- [ ] D6 Desktop smoke test, logging service, M10a acceptance criteria in `ROADMAP.md`.

## 8. Acceptance (M10a)

Windows installer installs and launches the game offline; a quick match plays as in the browser;
settings and tactic slots persist across restarts and survive a corrupted settings file through the
backup; export / import works in both editions; the security baseline is in place and documented;
the browser edition, all tests and the deterministic simulation are unchanged. Report anything not
verified (macOS, Linux, signing) as not verified.
