// Guard for published builds (desktop:build): real rosters and tournament draws in the git-ignored
// src/data/local/*.json must never be bundled. Fails when any of their names appear in dist/.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

if (process.env.VITE_LOCAL_ROSTERS === '1') {
  console.error('check-no-local-data: VITE_LOCAL_ROSTERS=1 makes a private build; it must not be published.')
  process.exit(1)
}
const localDir = 'src/data/local'
const files = existsSync(localDir)
  ? readdirSync(localDir).filter((f) => f.endsWith('.json') && !f.endsWith('.example.json'))
  : []
const needles = new Set()
const collect = (v, key) => {
  if (typeof v === 'string') {
    if (/name/i.test(key ?? '') && v.length >= 5) needles.add(v)
  } else if (Array.isArray(v)) v.forEach((x) => collect(x, key))
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) collect(x, k)
}
for (const f of files) {
  try {
    collect(JSON.parse(readFileSync(join(localDir, f), 'utf8')))
  } catch {
    /* not JSON: nothing to look for */
  }
}
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  )
const distDir = process.argv[2] ?? 'dist'
const text = walk(distDir)
  .filter((f) => /\.(js|json|html)$/.test(f))
  .map((f) => readFileSync(f, 'utf8'))
  .join('\n')
const found = [...needles].filter((n) => text.includes(n))
if (found.length > 0) {
  console.error(
    `check-no-local-data: ${found.length} name(s) from ${localDir} found in ${distDir}. Build refused.`,
  )
  process.exit(1)
}
console.log(`check-no-local-data: ok (${files.length} local file(s), ${needles.size} names checked)`)
