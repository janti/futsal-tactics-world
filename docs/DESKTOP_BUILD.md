# Desktop Edition: build

How to run, test and package the Desktop Edition. Design: `docs/DESKTOP_DESIGN.md`.
Security: `docs/DESKTOP_SECURITY.md`.

## Requirements

- Node.js 24 and npm (`npm install` brings `electron` 45.8.2 and `electron-builder` 26.18.0, pinned).
- Windows 10 / 11 x64 for the Windows build. Players need nothing installed: no Node, no Electron.
- The first `desktop:dist:*` run downloads Electron and the NSIS tools into the electron-builder cache.

## Commands

| Command                      | What it does                                                                                                            |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `npm run desktop:dev`        | Vite dev server on port 5180 + Electron loading it (hot reload; DevTools F12)                                           |
| `npm run desktop:build`      | `npm run build` (tsc + Vite), the local-data guard, then `electron/` -> `dist-electron/`                                |
| `npm run desktop:start`      | Runs the last `desktop:build` in Electron                                                                               |
| `npm run test:desktop`       | Desktop smoke tests (`tests/desktop`, Playwright `_electron`); run `desktop:build` first. Not part of `test:e2e`        |
| `npm run desktop:dist:win`   | `release/FutsalTacticsWorld-Setup-<version>-x64.exe` (NSIS) and `release/FutsalTacticsWorld-<version>-portable-x64.exe` |
| `npm run desktop:dist:mac`   | dmg (configured, **not built or tested**)                                                                               |
| `npm run desktop:dist:linux` | AppImage + deb (configured, **not built or tested**)                                                                    |
| `npm run desktop:icons`      | Renders `build/icons/icon.svg` to `build/icons/icon.png` (1024 px)                                                      |

A packaged build can be checked with the same Playwright setup:
`FTW_PACKAGED_EXE="<path>\Futsal Tactics World.exe" npm run test:desktop` (`tests/desktop/packaged.spec.ts`:
no request outside `app://game`, a quick match starts, a setting survives a restart). Use the installed
exe or `release/win-unpacked`; the portable exe is a self-extracting launcher that Playwright cannot
attach to.

## Local data is never published

`desktop:build` runs `scripts/check-no-local-data.mjs`: it refuses a build made with
`VITE_LOCAL_ROSTERS=1` and fails if any name from the git-ignored `src/data/local/*.json` (real rosters,
tournament draws) appears in `dist/`. The packaged app contains only `dist/`, `dist-electron/` and
`package.json` (no `node_modules`).

## Installer

- NSIS, per user (no administrator rights), the user may change the folder; desktop and Start menu
  shortcuts; uninstall keeps the user data (settings) unless removed by hand.
- Silent install / uninstall: `FutsalTacticsWorld-Setup-<version>-x64.exe /S /D=C:\Games\FTW` and
  `"Uninstall Futsal Tactics World.exe" /S`.
- User data: `%APPDATA%\Futsal Tactics World` (`settings.json`, `backups/`, `window.json`, `logs/`).
- The portable exe unpacks itself to a temp folder on every start (the first start takes ~15 s) and
  uses the same user data folder.

## Verified (2026-12-18, Windows 11 Home x64, version 0.1.0)

- `desktop:dist:win` built both files (installer 113 MB, portable 103 MB).
- Silent install into a test folder, then `packaged.spec.ts` against the installed exe: starts on
  `app://game`, no request outside it, DevTools closed, quick match starts, language kept across a
  restart. The portable exe opened its window and closed cleanly. Silent uninstall removed the program.
- **Not verified:** macOS, Linux, code signing, auto-update (none), installing over an older version.

## Code signing (not done yet)

Unsigned builds work but Windows SmartScreen shows "Windows protected your PC" on first launch
(More info -> Run anyway). To sign:

1. Get an OV or EV code-signing certificate (or Azure Trusted Signing).
2. Set `CSC_LINK` (path or base64 of the .pfx) and `CSC_KEY_PASSWORD` in the build environment, never in
   the repository; for Azure Trusted Signing use `win.azureSignOptions` in `electron-builder.yml`.
3. `npm run desktop:dist:win` signs the app exe, the installer and the uninstaller.

macOS needs an Apple Developer ID certificate and notarisation (`mac.notarize`), Linux packages are
usually not signed.

## Versions

The version shown in the main menu and in the file names is `version` in `package.json`
(`npm version <x.y.z> --no-git-tag-version`).
