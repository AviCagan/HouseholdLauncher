/*
  Production bundle sizes, read from a built dist/ folder.

    node scripts/perf/bundle-report.mjs dist [--json out.json]

  first load   what index.html makes the browser fetch before anything can
               render: the entry script, everything it imports statically
               (modulepreload), and the stylesheets
  per app      what opening that app adds on top of the first load: its
               lazily imported chunk and that chunk's static imports that the
               first load does not already have. 0 for an app bundled into
               the first load.

  Sizes are raw and gzip -9 (close to what a CDN serves). Fonts are listed
  separately: they never block rendering here (font-display: swap) and are
  fetched only when a screen uses them.
*/
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'

const dist = path.resolve(process.argv[2] ?? 'dist')
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
const assets = path.join(dist, 'assets')
const files = readdirSync(assets)

const size = (f) => {
  const buf = readFileSync(path.join(assets, f))
  return { raw: buf.length, gz: gzipSync(buf, { level: 9 }).length }
}
const staticImports = (f) => {
  const src = readFileSync(path.join(assets, f), 'utf8')
  const out = new Set()
  for (const m of src.matchAll(/(?:import|export)\s*(?:[\w*{}\s,$]*?from\s*)?["']\.\/([\w.-]+\.js)["']/g)) out.add(m[1])
  return [...out]
}
const closure = (roots) => {
  const seen = new Set()
  const walk = (f) => {
    if (seen.has(f)) return
    seen.add(f)
    staticImports(f).forEach(walk)
  }
  roots.forEach(walk)
  return seen
}
const sum = (list) => list.reduce((a, f) => { const s = size(f); return { raw: a.raw + s.raw, gz: a.gz + s.gz } }, { raw: 0, gz: 0 })

const html = readFileSync(path.join(dist, 'index.html'), 'utf8')
const entry = [...html.matchAll(/<script[^>]+src="[^"]*assets\/([\w.-]+\.js)"/g)].map((m) => m[1])
const preload = [...html.matchAll(/modulepreload[^>]+href="[^"]*assets\/([\w.-]+\.js)"/g)].map((m) => m[1])
const css = [...html.matchAll(/stylesheet[^>]+href="[^"]*assets\/([\w.-]+\.css)"/g)].map((m) => m[1])
const first = closure([...entry, ...preload])

const APPS = ['ThingsApp', 'MealsApp', 'OweApp', 'FinanceApp', 'WatchedApp', 'InventoryApp', 'EncyclopediaApp', 'MikvahApp', 'MedSchoolApp']
const perApp = {}
for (const app of APPS) {
  const chunk = files.find((f) => f.startsWith(`${app}-`) && f.endsWith('.js'))
  if (!chunk) {
    perApp[app] = { js: { raw: 0, gz: 0 }, css: { raw: 0, gz: 0 }, note: 'in the first load' }
    continue
  }
  const extra = [...closure([chunk])].filter((f) => !first.has(f))
  const appCss = files.filter((f) => f.startsWith(`${app}-`) && f.endsWith('.css'))
  perApp[app] = { js: sum(extra), css: sum(appCss), chunks: extra.length }
}

const fonts = files.filter((f) => f.endsWith('.woff2'))
const report = {
  dist,
  firstLoad: { js: sum([...first]), jsChunks: first.size, css: sum(css) },
  perApp,
  allJs: sum(files.filter((f) => f.endsWith('.js'))),
  fontsWoff2: { files: fonts.length, ...sum(fonts) },
}

const kb = (n) => `${(n / 1024).toFixed(1)} KiB`
console.log(`first load JS  ${kb(report.firstLoad.js.raw)} raw, ${kb(report.firstLoad.js.gz)} gzip (${first.size} files)`)
console.log(`first load CSS ${kb(report.firstLoad.css.raw)} raw, ${kb(report.firstLoad.css.gz)} gzip`)
for (const [app, r] of Object.entries(perApp)) {
  console.log(`  ${app.padEnd(16)} +${kb(r.js.raw)} raw, +${kb(r.js.gz)} gzip JS; +${kb(r.css.gz)} gzip CSS${r.note ? ` (${r.note})` : ''}`)
}
console.log(`all JS         ${kb(report.allJs.raw)} raw, ${kb(report.allJs.gz)} gzip`)
console.log(`fonts (woff2)  ${report.fontsWoff2.files} files, ${kb(report.fontsWoff2.raw)}`)
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 2))
