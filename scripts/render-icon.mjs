// Renders build/icons/icon.svg to build/icons/icon.png (1024 px; electron-builder makes .ico / .icns from it).
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'

const svg = readFileSync('build/icons/icon.svg', 'utf8')
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } })
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`)
await page.locator('svg').screenshot({ path: 'build/icons/icon.png', omitBackground: true })
await browser.close()
