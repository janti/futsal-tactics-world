# Desktop Edition: design

The Desktop Edition is the same game as the Browser Edition, packaged with Electron as an installable,
offline Windows program. Plan and task list: `docs/prompts/M10a-desktop-edition.md` (M10a, tasks D1-D6).
Build commands: `docs/DESKTOP_BUILD.md`. Security: `docs/DESKTOP_SECURITY.md`.

## Principles

- One game, two editions. The renderer runs the very same `dist/` build in both; there is no
  desktop-only gameplay code. Same seeds give the same match.
- `src/simulation` and `src/ai` stay deterministic and platform-free: they import nothing from
  `electron`, `node:*` or `src/platform` (checked by `tests/unit/platform.test.ts`).
- Platform differences live only in `src/platform/` (renderer side) and `electron/` (main process and
  preload).
- No new storage system: the platform layer sits under `src/ui/store.ts` and `src/ui/tournamentStore.ts`,
  which keep their keys and Zustand state.

## Renderer side: `src/platform/`

| File                  | Role                                                                                                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PlatformTypes.ts`    | `PlatformServices`: `kind`, synchronous `storage` (`get/set/remove`), `exportFile`, `importFile`, `setFullscreen`, `isFullscreen`, `quit?`, `appInfo` |
| `BrowserPlatform.ts`  | `localStorage`, `<a download>`, `<input type=file>`, the Fullscreen API. Never throws, exactly as the old direct `localStorage` calls                 |
| `DesktopPlatform.ts`  | Uses only `window.ftwDesktop` (the preload bridge)                                                                                                    |
| `PlatformDetector.ts` | Desktop when `window.ftwDesktop` exists, otherwise browser                                                                                            |
| `index.ts`            | `platform` (chosen once at start-up) and `APP_VERSION` (from `package.json` through Vite `define`)                                                    |

Storage is synchronous because the stores read their settings while their modules load. The desktop
storage is an in-memory map: the preload's `init()` returns the whole settings file once at start-up
(one `sendSync`, the only synchronous IPC). Every change updates the map at once, is mirrored in
`localStorage` (so a failed file write loses nothing) and is sent to the main process, batched per
microtask. The main process (`SettingsService`) applies it in memory and writes the file 300 ms later, so a
slider dragged across its range writes once; a pending write is flushed before the app quits. On the
first desktop start (no settings file) the profile's `ftw.*` `localStorage` keys are adopted once.

Files in `userData` (Windows: `%APPDATA%\futsal-tactics-world`): `settings.json` (all `ftw.*` keys:
settings, tactic slots, quick-match setup, the running tournament) in the envelope
`{format: "futsal-tactics-world", version, savedAt, data}`, `backups/settings.<n>.json` (last 5 writes),
`settings.json.corrupt` (a file that failed to load, kept for inspection). `SaveFileService` handles any
named document the same way, ready for M9 save games.

## Export / import, window, Quit (both editions where it applies)

- Title screen, Settings tab, "Game data and window" (`src/ui/menus/AppDataSection.tsx`): fullscreen,
  "Export settings", "Import settings". The file (`src/platform/settingsTransfer.ts`) is
  `{format: "futsal-tactics-world-settings", version: 1, exportedAt, appVersion, data: {ftw.*: string}}`:
  every stored key (settings, controls, tactic slots, quick-match setup, the running tournament). An
  import is checked (format, version, `ftw.*` string values only; a newer version or anything else is
  refused with a translated message), confirmed, replaces all `ftw.*` keys and reloads the page so
  every store reads it at start-up. Each store still sanitises its own values when it loads them.
- Browser: download through `<a download>`, import through `<input type=file>`, Fullscreen API.
  Desktop: native save / open dialogs in the main process (`ipc/fileHandlers.ts`), the window's
  fullscreen (`ipc/windowHandlers.ts`, the game is told about F11 changes).
- `window.json` in userData (`WindowService`): normal size and position, maximised, fullscreen; a
  position on a monitor that is gone is dropped, the size is fitted to the largest display.
- Main menu: "Quit" only in the desktop edition; "Browser Edition · v…" / "Desktop Edition · v…" in both.

## Main side: `electron/`

Compiled by `tsconfig.electron.json` to `dist-electron/` as CommonJS (the root package is ESM;
`electron/package.json` and the generated `dist-electron/package.json` say `commonjs`).

| File             | Role                                                                                                                                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.ts`        | Single-instance lock, one `BrowserWindow`, life cycle, `app://` protocol, hardening, F11                                                                                                                                          |
| `preload.ts`     | `contextBridge.exposeInMainWorld('ftwDesktop', …)`: the typed API of `bridgeTypes.ts`. One file: a sandboxed preload cannot require local modules, so it repeats the channel names (`satisfies typeof CHANNELS` keeps them equal) |
| `bridgeTypes.ts` | `DesktopBridge` / `DesktopInit` types shared by preload and `src/platform`, and `CHANNELS`                                                                                                                                        |
| `protocol.ts`    | Serves `app://game/<path>` from `dist/` (GET only, path checked, CSP header on every response)                                                                                                                                    |
| `csp.ts`         | The Content Security Policy                                                                                                                                                                                                       |
| `ipc/`           | `register.ts` (sender check on every handler), `systemHandlers`, `storageHandlers`, `fileHandlers`, `windowHandlers`                                                                                                              |
| `services/`      | `SettingsService`, `SaveFileService`, `BackupService`, `WindowService`, `LoggingService`                                                                                                                                          |
| `security/`      | `validateSender`, `validatePayload`, `pathValidation`                                                                                                                                                                             |

The main process never runs the simulation; it only serves files, stores JSON and manages the window.
All file access is asynchronous (`fs/promises`); the start-up snapshot is loaded before the window is
created, so the synchronous `init()` only reads memory.

## Decisions

- **`app://game` instead of `file://`**: a real origin (so `localStorage`, `fetch` and the CSP behave
  as on the web), no access to the rest of the disk, and navigation can be checked by origin.
- **Development** (`npm run desktop:dev`) loads the Vite dev server (port 5180, own port so it never
  clashes with `npm run dev` on 5173) in Electron; the CSP is not applied there (Vite needs inline
  scripts for hot reload). The dev server origin is trusted only when the app is not packaged.
- **No menu bar on Windows / Linux**: Alt is a game key and would open the menu. macOS keeps a minimal
  app menu (Cmd+Q, edit, fullscreen, window). DevTools only in an unpackaged app (F12, Ctrl+Shift+I).
- **Synchronous start-up snapshot** rather than an async boot: the stores keep their synchronous reads
  and no game module changes order.
- **Versions** come from `package.json` (`APP_VERSION` in the renderer, `app.getVersion()` in main).
- **No auto-update and no code signing yet** (see `DESKTOP_BUILD.md`).
- **Test profile**: `FTW_USER_DATA_DIR` sets `userData` for `test:desktop`; ignored in a packaged app.
