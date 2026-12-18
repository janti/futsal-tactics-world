import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { CONTENT_SECURITY_POLICY } from './csp'
import { resolveInside } from './security/pathValidation'
import { APP_HOST } from './security/validateSender'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
}

/**
 * Serves `app://game/<path>` from the built `dist/` folder. Only GET, only our host, only files
 * inside `distDir`; every response carries the CSP.
 */
export async function serveAppRequest(request: Request, distDir: string): Promise<Response> {
  const headers = {
    'Content-Security-Policy': CONTENT_SECURITY_POLICY,
    'X-Content-Type-Options': 'nosniff',
  }
  let url: URL
  try {
    url = new URL(request.url)
  } catch {
    return new Response('Bad request', { status: 400, headers })
  }
  if (request.method !== 'GET' || url.host !== APP_HOST)
    return new Response('Forbidden', { status: 403, headers })
  let rel: string
  try {
    rel = decodeURIComponent(url.pathname)
  } catch {
    return new Response('Bad request', { status: 400, headers })
  }
  if (rel === '/' || rel === '') rel = '/index.html'
  const file = resolveInside(distDir, rel)
  if (!file) return new Response('Not found', { status: 404, headers })
  try {
    const body = await readFile(file)
    const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
    return new Response(body, { status: 200, headers: { ...headers, 'Content-Type': type } })
  } catch {
    return new Response('Not found', { status: 404, headers })
  }
}
