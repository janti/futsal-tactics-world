import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

/** Browser edition: edition + version in the menu, settings export (download) and import (file picker). */
test('browser: edition note, settings export and import', async ({ page }, info) => {
  await page.goto('/?gfx=low')
  await expect(page.getByTestId('edition')).toContainText(/Browser Edition|Selainversio/)
  await expect(page.getByTestId('quit')).toHaveCount(0)
  await page.getByTestId('title-tab-settings').click()

  const download = page.waitForEvent('download')
  await page.getByTestId('settings-export').click()
  const file = info.outputPath('settings.json')
  await (await download).saveAs(file)
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  expect(saved.format).toBe('futsal-tactics-world-settings')
  const lang = (await page.locator('.lang-switch .active').textContent())!.trim()
  expect(saved.data['ftw.lang'] ?? lang.toLowerCase()).toBe(lang.toLowerCase())

  // Store the language explicitly, export, switch, import: the exported language comes back.
  const other = lang === 'FI' ? 'EN' : 'FI'
  await page.locator('.lang-switch button', { hasText: lang }).click()
  const download2 = page.waitForEvent('download')
  await page.getByTestId('settings-export').click()
  await (await download2).saveAs(file)
  await page.locator('.lang-switch button', { hasText: other }).click()
  page.once('dialog', (d) => void d.accept())
  const chooser = page.waitForEvent('filechooser')
  await page.getByTestId('settings-import').click()
  await (await chooser).setFiles(file)
  await expect(page.locator('.lang-switch .active')).toHaveText(lang, { timeout: 10_000 })

  // An invalid file is refused with a message.
  await page.getByTestId('title-tab-settings').click()
  const chooser2 = page.waitForEvent('filechooser')
  await page.getByTestId('settings-import').click()
  await (
    await chooser2
  ).setFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') })
  await expect(page.getByTestId('app-data-message')).toHaveClass(/error/)
})
