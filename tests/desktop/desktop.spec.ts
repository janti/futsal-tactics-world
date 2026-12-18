import { _electron as electron, expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * Desktop smoke test: the built app starts, the menu shows, a quick match starts, a setting is stored in
 * userData/settings.json and survives a restart, also when that file is corrupted (backup).
 */

const userData = mkdtempSync(join(tmpdir(), 'ftw-desktop-'))

async function launch(): Promise<{ app: ElectronApplication; page: Page; errors: string[] }> {
  if (!existsSync('dist-electron/main.js') || !existsSync('dist/index.html'))
    throw new Error('Run `npm run desktop:build` first')
  const app = await electron.launch({ args: ['.'], env: { ...process.env, FTW_USER_DATA_DIR: userData } })
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(e.message))
  return { app, page, errors }
}

test.afterAll(() => rmSync(userData, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))

test('desktop: starts, quick match, settings survive a restart', async () => {
  let { app, page, errors } = await launch()
  expect(page.url()).toBe('app://game/index.html')
  // The renderer has no Node and only the allow-listed bridge.
  expect(await page.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe('undefined')
  expect(
    await page.evaluate(() => Object.keys((window as { ftwDesktop?: object }).ftwDesktop ?? {}).sort()),
  ).toEqual([
    'exportFile',
    'importFile',
    'init',
    'onFullscreenChange',
    'quit',
    'setFullscreen',
    'writeStorage',
  ])
  await expect(page.getByTestId('quick-match')).toBeVisible()
  // Security baseline: CSP on every response, no pop-ups (navigation: tests/unit/desktopSecurity.test.ts).
  const csp = await page.evaluate(async () =>
    (await fetch('/index.html')).headers.get('content-security-policy'),
  )
  expect(csp).toContain("script-src 'self'")
  expect(await page.evaluate(() => window.open('https://example.com') === null)).toBe(true)
  expect(app.windows().length).toBe(1)

  // A setting: switch the language to the other one.
  const active = (await page.locator('.lang-switch .active').textContent())?.trim()
  const other = active === 'FI' ? 'EN' : 'FI'
  await page.locator('.lang-switch button', { hasText: other }).click()
  await expect(page.locator('.lang-switch .active')).toHaveText(other)

  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('game-canvas')).toBeVisible()
  await expect(page.getByTestId('scoreboard')).toBeVisible()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true, undefined, {
    timeout: 30_000,
  })
  await page.screenshot({ path: 'test-results/desktop-match.png' })
  expect(errors).toEqual([])
  await app.close()

  const settingsFile = join(userData, 'settings.json')
  expect(JSON.parse(readFileSync(settingsFile, 'utf8')).data['ftw.lang']).toBe(other.toLowerCase())

  // Restart: read back from the file (not from the page's localStorage, which is cleared).
  ;({ app, page, errors } = await launch())
  await expect(page.getByTestId('quick-match')).toBeVisible()
  await expect(page.locator('.lang-switch .active')).toHaveText(other)
  await page.evaluate(() => localStorage.clear())
  expect(errors).toEqual([])
  await app.close()

  // A corrupted settings file comes back from the newest backup.
  writeFileSync(settingsFile, '{ broken')
  ;({ app, page, errors } = await launch())
  await expect(page.getByTestId('quick-match')).toBeVisible()
  await expect(page.locator('.lang-switch .active')).toHaveText(other)
  expect(errors).toEqual([])
  await app.close()

  // The log records the start and the restore, never settings contents.
  const logText = readFileSync(join(userData, 'logs', 'main.log'), 'utf8')
  expect(logText).toContain('INFO start')
  expect(logText).toContain('restored from a backup')
  expect(logText).not.toContain('ftw.')
})

test('desktop: edition, fullscreen, export / import, window state, Quit', async () => {
  const exported = join(userData, 'export-test.json')
  let { app, page, errors } = await launch()
  await expect(page.getByTestId('edition')).toContainText(/Desktop Edition|Työpöytäversio/)
  await page.getByTestId('title-tab-settings').click()

  // Fullscreen from the settings, and the window follows.
  const isFull = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isFullScreen())
  await page.getByTestId('setting-fullscreen').check()
  await expect.poll(isFull).toBe(true)
  await page.getByTestId('setting-fullscreen').uncheck()
  await expect.poll(isFull).toBe(false)
  await expect(page.getByTestId('setting-fullscreen')).not.toBeChecked()
  await page.getByTestId('app-data').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/desktop-menu.png' })

  // Export through the (stubbed) native save dialog.
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = (async () => ({
      canceled: false,
      filePath: file,
    })) as typeof dialog.showSaveDialog
  }, exported)
  await page.getByTestId('settings-export').click()
  await expect(page.getByTestId('app-data-message')).toBeVisible()
  const saved = JSON.parse(readFileSync(exported, 'utf8'))
  expect(saved.format).toBe('futsal-tactics-world-settings')
  const lang = saved.data['ftw.lang'] as string

  // Change the language, then import the file back: the language returns after the reload.
  const other = lang === 'fi' ? 'EN' : 'FI'
  await page.locator('.lang-switch button', { hasText: other }).click()
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = (async () => ({
      canceled: false,
      filePaths: [file],
    })) as typeof dialog.showOpenDialog
  }, exported)
  page.once('dialog', (d) => void d.accept())
  await page.getByTestId('settings-import').click()
  await expect(page.locator('.lang-switch .active')).toHaveText(lang.toUpperCase(), { timeout: 10_000 })

  // An invalid file is refused with a message.
  writeFileSync(exported, '{"hello": 1}')
  await page.getByTestId('title-tab-settings').click()
  await page.getByTestId('settings-import').click()
  await expect(page.getByTestId('app-data-message')).toHaveClass(/error/)

  // Window size is remembered.
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]!.setBounds({ width: 1100, height: 700 }),
  )
  await page.waitForTimeout(200)
  expect(errors).toEqual([])
  await app.close()
  ;({ app, page, errors } = await launch())
  const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getNormalBounds())
  expect([size.width, size.height]).toEqual([1100, 700])

  // Quit from the main menu ends the app.
  const closed = app.waitForEvent('close')
  await page.getByTestId('quit').click()
  await closed
  expect(errors).toEqual([])
})
