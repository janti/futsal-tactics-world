import { app, BrowserWindow, Menu, protocol, screen, session } from 'electron'
import path from 'node:path'
import { serveAppRequest } from './protocol'
import { registerFileHandlers } from './ipc/fileHandlers'
import { registerStorageHandlers } from './ipc/storageHandlers'
import { registerSystemHandlers } from './ipc/systemHandlers'
import { forwardFullscreenChanges, registerWindowHandlers } from './ipc/windowHandlers'
import { LoggingService } from './services/LoggingService'
import { SettingsService } from './services/SettingsService'
import { MIN_SIZE, WindowService, type WindowState } from './services/WindowService'
import type { IpcContext } from './ipc/register'
import { APP_ORIGIN, APP_SCHEME, isTrustedUrl } from './security/validateSender'

// The Vite dev server is used only by `desktop:dev` with an unpackaged app.
const devServerUrl = !app.isPackaged ? process.env.FTW_DEV_SERVER_URL : undefined
const ctx: IpcContext = { devServerUrl }
const distDir = path.join(app.getAppPath(), 'dist')
// Tests (`test:desktop`) give each run its own profile; never in a packaged app.
if (!app.isPackaged && process.env.FTW_USER_DATA_DIR) app.setPath('userData', process.env.FTW_USER_DATA_DIR)

protocol.registerSchemesAsPrivileged([
  { scheme: APP_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
])

let mainWindow: BrowserWindow | null = null
let settings: SettingsService
let windows: WindowService
let log: LoggingService | undefined

function createWindow(state: WindowState): BrowserWindow {
  const win = new BrowserWindow({
    width: state.width,
    height: state.height,
    ...(state.x !== undefined && state.y !== undefined ? { x: state.x, y: state.y } : {}),
    minWidth: MIN_SIZE.width,
    minHeight: MIN_SIZE.height,
    show: false,
    backgroundColor: '#0b1220',
    title: 'Futsal Tactics World',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      spellcheck: false,
      devTools: !app.isPackaged,
    },
  })
  // No menu bar on Windows / Linux: Alt must stay a game key. macOS keeps a minimal app menu.
  if (process.platform !== 'darwin') win.removeMenu()
  win.once('ready-to-show', () => {
    if (state.maximized) win.maximize()
    win.show()
    if (state.fullscreen) win.setFullScreen(true)
  })
  windows.track(win)
  win.webContents.on(
    'render-process-gone',
    (_event, details) => void log?.error('renderer gone', details.reason),
  )
  forwardFullscreenChanges(win)
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11') {
      event.preventDefault()
      win.setFullScreen(!win.isFullScreen())
    } else if (
      !app.isPackaged &&
      (input.key === 'F12' || (input.control && input.shift && input.key === 'I'))
    ) {
      win.webContents.toggleDevTools()
    }
  })
  void win.loadURL(devServerUrl ?? `${APP_ORIGIN}/index.html`)
  return win
}

function hardenWebContents(): void {
  app.on('web-contents-created', (_event, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }))
    contents.on('will-navigate', (event, url) => {
      if (!isTrustedUrl(url, devServerUrl)) event.preventDefault()
    })
    contents.on('will-redirect', (event, url) => {
      if (!isTrustedUrl(url, devServerUrl)) event.preventDefault()
    })
    contents.on('will-attach-webview', (event) => event.preventDefault())
  })
}

function setMenu(): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { label: 'View', submenu: [{ role: 'togglefullscreen' }] },
      { role: 'windowMenu' },
    ]),
  )
}

process.on('uncaughtException', (e) => void log?.error('main uncaught exception', e))
process.on('unhandledRejection', (e) => void log?.error('main unhandled rejection', e))

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  hardenWebContents()
  app.whenReady().then(async () => {
    log = new LoggingService(app.getPath('userData'))
    ctx.warn = log.warn
    void log.info('start', { version: app.getVersion(), os: process.platform, packaged: app.isPackaged })
    settings = new SettingsService(app.getPath('userData'))
    windows = new WindowService(app.getPath('userData'))
    await settings.load()
    if (settings.restoredFromBackup) void log.warn('settings.json was corrupt: restored from a backup')
    const workAreas = () => screen.getAllDisplays().map((d) => d.workArea)
    const windowState = await windows.load(workAreas())
    // Nothing is ever granted: no camera, microphone, notifications, geolocation, ...
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    protocol.handle(APP_SCHEME, (request) => serveAppRequest(request, distDir))
    setMenu()
    registerSystemHandlers(ctx, settings, () => mainWindow)
    registerStorageHandlers(ctx, settings)
    registerFileHandlers(ctx, () => mainWindow)
    registerWindowHandlers(ctx, () => mainWindow)
    const open = (state: WindowState) => {
      mainWindow = createWindow(state)
      mainWindow.on('closed', () => (mainWindow = null))
    }
    open(windowState)
    app.on('activate', () => {
      if (!mainWindow) open(windowState)
    })
  })
  app.on('window-all-closed', () => app.quit())
  // Write a pending settings change and the window state before the process ends.
  let flushed = false
  app.on('before-quit', (event) => {
    if (flushed || !settings) return
    event.preventDefault()
    flushed = true
    windows.capture(mainWindow)
    void Promise.allSettled([settings.flush(), windows.save(), log?.info('quit')]).finally(() => app.quit())
  })
}
