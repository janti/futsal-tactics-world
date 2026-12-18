// `npm run desktop:dev`: Vite dev server (port 5180) + Electron loading it, with hot reload of the game.
import { spawn } from 'node:child_process'
import electronPath from 'electron'
import { createServer } from 'vite'
import './desktop-build-electron.mjs'

const server = await createServer({ server: { port: 5180, strictPort: true } })
await server.listen()
const url = server.resolvedUrls?.local[0] ?? 'http://localhost:5180/'
const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, FTW_DEV_SERVER_URL: url },
})
child.on('exit', async (code) => {
  await server.close()
  process.exit(code ?? 0)
})
