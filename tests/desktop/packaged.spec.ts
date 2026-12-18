import { _electron as electron, expect, test } from '@playwright/test'

/**
 * A packaged build (installed or portable .exe): starts, makes no request outside app://game (offline),
 * starts a quick match, keeps a setting across a restart. Run with
 * `FTW_PACKAGED_EXE=<path to exe> npm run test:desktop`; skipped otherwise.
 */
const exe = process.env.FTW_PACKAGED_EXE

test('packaged: offline start, quick match, setting survives a restart', async () => {
  test.skip(!exe, 'FTW_PACKAGED_EXE not set')
  const launch = async () => {
    const app = await electron.launch({ executablePath: exe!, args: [] })
    const page = await app.firstWindow()
    const outside: string[] = []
    const errors: string[] = []
    page.on('request', (r) => {
      if (!r.url().startsWith('app://game/') && !r.url().startsWith('data:') && !r.url().startsWith('blob:'))
        outside.push(r.url())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    return { app, page, outside, errors }
  }

  let { app, page, outside, errors } = await launch()
  expect(page.url()).toBe('app://game/index.html')
  await expect(page.getByTestId('edition')).toContainText(/Desktop Edition|Työpöytäversio/)
  await expect(page.getByTestId('edition')).toContainText('v0.')
  // DevTools are off in a packaged build.
  expect(
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0]!.webContents.isDevToolsOpened(),
    ),
  ).toBe(false)
  const active = (await page.locator('.lang-switch .active').textContent())!.trim()
  const other = active === 'FI' ? 'EN' : 'FI'
  await page.locator('.lang-switch button', { hasText: other }).click()
  await page.getByTestId('quick-match').click()
  await page.getByTestId('start-match').click()
  await expect(page.getByTestId('game-canvas')).toBeVisible()
  await page.waitForFunction(() => window.__FTW__?.getState().restart?.ready === true, undefined, {
    timeout: 30_000,
  })
  await page.screenshot({ path: 'test-results/packaged-match.png' })
  expect(outside).toEqual([])
  expect(errors).toEqual([])
  await app.close()

  ;({ app, page, outside, errors } = await launch())
  await expect(page.locator('.lang-switch .active')).toHaveText(other)
  // Put the language back as it was.
  await page.locator('.lang-switch button', { hasText: active }).click()
  await page.waitForTimeout(600)
  expect(outside).toEqual([])
  expect(errors).toEqual([])
  await app.close()
})
