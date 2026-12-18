import { defineConfig } from '@playwright/test'

// Desktop edition smoke test (`npm run test:desktop`, after `npm run desktop:build`); not part of test:e2e.
export default defineConfig({
  testDir: './tests/desktop',
  timeout: 120_000,
  workers: 1,
  use: { trace: 'retain-on-failure' },
})
