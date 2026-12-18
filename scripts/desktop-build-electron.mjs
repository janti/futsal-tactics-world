// Compiles the Electron main process and preload to dist-electron/ (CommonJS; the root package is ESM).
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'

rmSync('dist-electron', { recursive: true, force: true })
execFileSync(
  process.execPath,
  ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.electron.json', '--noEmit', 'false'],
  { stdio: 'inherit' },
)
mkdirSync('dist-electron', { recursive: true })
writeFileSync('dist-electron/package.json', '{ "type": "commonjs" }\n')
