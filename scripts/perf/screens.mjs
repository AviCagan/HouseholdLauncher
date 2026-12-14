/*
  Screenshots of a local-only build on the made-up sample data, at the
  approved mockups' size (390x844), for comparing against them.

    node scripts/perf/screens.mjs --dist dist --sample /tmp/sample.json --out /tmp/shots \
      [--steps home,things,things:Shopping,meals,owe,mikvah] [--dark] [--width 1280 --height 800]

  A step is an app's home-screen tile name or id, optionally ":Tab" to tap a
  tab (a nav button whose text starts with it) after opening.
*/
import { chromium } from 'playwright'
import http from 'node:http'
import { readFileSync, existsSync, statSync, mkdirSync } from 'node:fs'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1] === undefined || all[i + 1].startsWith('--') ? 'true' : all[i + 1]]] : acc), []),
)
const DIST = path.resolve(args.dist ?? 'dist')
const SAMPLE = readFileSync(args.sample ?? 'sample-db.json', 'utf8')
const OUT = path.resolve(args.out ?? 'shots')
const STEPS = (args.steps ?? 'home,things,things:Shopping,meals,owe,mikvah').split(',')
const BASE = '/HouseholdLauncher/'
const ME = '11111111-1111-4111-8111-111111111111'
const TILE = { things: 'Things', meals: 'Meals', owe: 'Owe & Owed', finance: 'Finance', watched: 'Watched', inventory: 'Inventory', encyclopedia: 'A&J Encyclopedia', mikvah: 'Calendar', medschool: 'Med School 2028' }
mkdirSync(OUT, { recursive: true })

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml' }
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname.endsWith('__seed')) return res.end('<!doctype html>')
  let file = path.join(DIST, url.pathname.slice(BASE.length) || 'index.html')
  if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const origin = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-background-networking'] })
const context = await browser.newContext({ viewport: { width: Number(args.width ?? 390), height: Number(args.height ?? 844) }, deviceScaleFactor: 2, serviceWorkers: 'block', colorScheme: args.dark ? 'dark' : 'light' })
const page = await context.newPage()
page.on('pageerror', (e) => console.error('pageerror:', String(e)))
await page.goto(`${origin}${BASE}__seed`)
await page.evaluate(async ({ sample, me }) => {
  await new Promise((resolve) => {
    const o = indexedDB.open('keyval-store', 1)
    o.onupgradeneeded = () => o.result.createObjectStore('keyval')
    o.onsuccess = () => {
      const tx = o.result.transaction('keyval', 'readwrite')
      tx.objectStore('keyval').put(JSON.parse(sample), 'things:local:v1')
      tx.oncomplete = () => { o.result.close(); resolve() }
    }
  })
  localStorage.setItem('things:profile', me)
  localStorage.setItem(`things.tour.v1.${me}`, 'yes')
}, { sample: SAMPLE, me: ME })
await page.goto(`${origin}${BASE}`)
await page.waitForTimeout(1500)

const backHome = async () => {
  for (const label of ['Back to the launcher', 'Back to home', 'Home']) {
    const b = page.locator(`[data-layer="shown"] [aria-label="${label}"]:visible, [aria-label="${label}"]:visible`).first()
    if (await b.count()) { await b.click(); await page.waitForTimeout(500); return }
  }
}
let current = 'home'
for (const step of STEPS) {
  const [app, tab] = step.split(':')
  if (app === 'home') {
    if (current !== 'home') await backHome()
    current = 'home'
  } else if (app !== current) {
    if (current !== 'home') await backHome()
    await page.getByText(TILE[app] ?? app, { exact: true }).first().click()
    await page.waitForTimeout(900)
    current = app
  }
  if (tab) {
    await page.locator('[data-layer="shown"] nav button, [data-layer="shown"] nav a').filter({ hasText: new RegExp(`^\\s*${tab}`) }).first().click()
    await page.waitForTimeout(700)
  }
  const file = path.join(OUT, `${step.replace(':', '-')}${args.dark ? '-dark' : ''}.png`)
  await page.screenshot({ path: file })
  console.log(file)
}
await browser.close()
server.close()
