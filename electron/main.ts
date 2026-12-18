import { app, BrowserWindow, Menu, protocol, session } from 'electron'
import path from 'node:path'
import { serveAppRequest } from './protocol'
import { registerStorageHandlers } from './ipc/storageHandlers'
import { registerSystemHandlers } from './ipc/systemHandlers'
import { SettingsService } from './services/SettingsService'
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

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 960,
    minHeight: 540,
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
  win.once('ready-to-show', () => win.show())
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
    settings = new SettingsService(app.getPath('userData'))
    await settings.load()
    // Nothing is ever granted: no camera, microphone, notifications, geolocation, ...
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    protocol.handle(APP_SCHEME, (request) => serveAppRequest(request, distDir))
    setMenu()
    registerSystemHandlers(ctx, settings, () => mainWindow)
    registerStorageHandlers(ctx, settings)
    mainWindow = createWindow()
    mainWindow.on('closed', () => (mainWindow = null))
    app.on('activate', () => {
      if (!mainWindow) mainWindow = createWindow()
    })
  })
  app.on('window-all-closed', () => app.quit())
  // Write a pending settings change before the process ends.
  let flushed = false
  app.on('before-quit', (event) => {
    if (flushed || !settings) return
    event.preventDefault()
    flushed = true
    void settings.flush().finally(() => app.quit())
  })
}
