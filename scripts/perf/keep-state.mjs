/*
  Does leaving and coming back keep things as they were? A browser check of
  the keep-alive behaviour on a local-only build with the sample data.

    node scripts/perf/keep-state.mjs --dist dist --sample /tmp/sample.json

  Prints one line per check and exits non-zero if any fails:
    - text typed in Owe & Owed's add bar survives going home and reopening
    - text typed in Things' To-do add row survives a trip to Shopping and back
    - Meals' scroll position survives switching section and back
    - an app opened, left and reopened is the same DOM (not rebuilt)
    - the tab you left Things on is the tab it reopens on
    - Finance reopens on the section it was left on, with the ledger's search kept
*/
import { chromium } from 'playwright'
import http from 'node:http'
import { readFileSync, existsSync, statSync } from 'node:fs'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
)
const DIST = path.resolve(args.dist ?? 'dist')
const SAMPLE = readFileSync(args.sample ?? 'sample-db.json', 'utf8')
const BASE = '/HouseholdLauncher/'
const ME = '11111111-1111-4111-8111-111111111111'
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' }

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
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
await context.route('**/*', (route) => (new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort()))
const page = await context.newPage()
await page.goto(`${origin}${BASE}__seed`)
await page.evaluate(
  async ({ sample, me }) => {
    await new Promise((resolve) => {
      const o = indexedDB.open('keyval-store', 1)
      o.onupgradeneeded = () => o.result.createObjectStore('keyval')
      o.onsuccess = () => {
        const tx = o.result.transaction('keyval', 'readwrite')
        tx.objectStore('keyval').put(JSON.parse(sample), 'things:local:v1')
        tx.oncomplete = () => {
          o.result.close()
          resolve()
        }
      }
    })
    localStorage.setItem('things:profile', me)
    localStorage.setItem(`things.tour.v1.${me}`, 'yes')
  },
  { sample: SAMPLE, me: ME },
)
await page.goto(`${origin}${BASE}`)
await page.getByText('Things', { exact: true }).first().waitFor()
await page.waitForTimeout(800)

/** The first match that is actually on screen (kept-alive screens are hidden, not gone). */
const shown = (sel) => page.locator(`${sel} >> visible=true`).first()
const home = async () => {
  await shown('[aria-label="Home"], [aria-label="Back to home"], [aria-label="Back to the launcher"]').click()
  await page.waitForTimeout(300)
}
const open = async (tile) => {
  await page.getByText(tile, { exact: true }).first().click()
  await page.waitForTimeout(400)
}
const results = []
const check = (name, ok, detail = '') => results.push({ name, ok, detail })

// Owe: a half-typed entry survives going home and back.
await open('Owe & Owed')
await shown('input[aria-label="Who"]').fill('Half-typed name')
await home()
await open('Owe & Owed')
check('Owe add bar keeps typed text across home and back', (await shown('input[aria-label="Who"]').inputValue()) === 'Half-typed name')

// Same DOM node after reopening (kept alive, not rebuilt).
await page.evaluate(() => {
  ;[...document.querySelectorAll('.owe-ledger')].find((el) => el.offsetParent !== null).dataset.mark = 'kept'
})
await home()
await open('Owe & Owed')
check('Reopened app is the same DOM, not a rebuild', (await shown('.owe-ledger').getAttribute('data-mark')) === 'kept')
await home()

// Things: a half-typed to-do survives a trip to Shopping and back; the tab is kept.
await open('Things')
const todoInput = shown('input[aria-label^="Add a to-do"]')
await todoInput.fill('dentist fri')
await shown('nav button:has-text("Shopping")').click()
await page.waitForTimeout(300)
await shown('nav button:has-text("To-do")').click()
await page.waitForTimeout(300)
check('Things To-do add row keeps typed text across tabs', (await todoInput.inputValue()) === 'dentist fri')
await shown('nav button:has-text("Shopping")').click()
await page.waitForTimeout(300)
await home()
await open('Things')
check('Things reopens on the tab it was left on', (await shown('nav button[aria-current="page"]').innerText()).includes('Shopping'))
await shown('nav button:has-text("To-do")').click()
await page.waitForTimeout(200)
await home()

// Meals: scroll position survives switching section and back.
await open('Meals')
const scrollerTop = () =>
  page.evaluate(() => {
    const pane = [...document.querySelectorAll('.meals [data-layer="shown"].scroll-y')].find((p) => p.offsetParent !== null)
    return pane ? pane.scrollTop : -1
  })
await page.evaluate(() => {
  const pane = [...document.querySelectorAll('.meals [data-layer="shown"].scroll-y')].find((p) => p.offsetParent !== null)
  if (pane) pane.scrollTop = 240
})
await page.waitForTimeout(150)
const before = await scrollerTop()
await shown('nav[aria-label="Meals sections"] button:has-text("Dishes")').click()
await page.waitForTimeout(300)
await shown('nav[aria-label="Meals sections"] button:has-text("This week")').click()
await page.waitForTimeout(300)
const after = await scrollerTop()
check('Meals keeps its scroll position across sections', before > 0 && after === before, `before ${before}, after ${after}`)

await home()

// Things: one gear, in the same place on every list.
await open('Things')
const boxes = []
for (const tab of ['To-do', 'Chores', 'Shopping', 'Wishlist']) {
  await shown(`nav button:has-text("${tab}")`).click()
  await page.waitForTimeout(300)
  const gears = await page.locator('[aria-label="Things settings"] >> visible=true').count()
  const b = await shown('[aria-label="Things settings"]').boundingBox()
  boxes.push({ tab, gears, at: b ? `${Math.round(b.x)},${Math.round(b.y)}` : 'none' })
}
check(
  'Things has one gear, in the same place on every list',
  boxes.every((b) => b.gears === 1 && b.at === boxes[0].at && b.at !== 'none'),
  boxes.map((b) => `${b.tab} ${b.gears}@${b.at}`).join('; '),
)
await shown('nav button:has-text("To-do")').click()
await page.waitForTimeout(200)
await home()

// Watched: the power-on plays the first time only.
const poweringNow = () =>
  page.evaluate(() => {
    const el = [...document.querySelectorAll('.tv-screen')].find((x) => x.offsetParent !== null)
    return el ? el.classList.contains('tv-poweron') : null
  })
await page.getByText('Watched', { exact: true }).first().click()
await page.waitForTimeout(60)
const first = await poweringNow()
await page.waitForTimeout(900)
await home()
await page.getByText('Watched', { exact: true }).first().click()
await page.waitForTimeout(60)
const again = await poweringNow()
check('Watched powers on the first time only', first === true && again === false, `first ${first}, reopen ${again}`)

await home()

// Finance: the section and the ledger's search survive going home and back, in the same DOM.
await open('Finance')
await shown('nav[aria-label="Finance sections"] button:has-text("LEDGER")').click()
await page.waitForTimeout(300)
await shown('input[aria-label="Search transactions"]').fill('grocer')
await page.waitForTimeout(200)
await page.evaluate(() => {
  ;[...document.querySelectorAll('.fin')].find((el) => el.offsetParent !== null).dataset.mark = 'kept'
})
await home()
await open('Finance')
const finSection = await shown('nav[aria-label="Finance sections"] button[aria-current="page"]').innerText()
const finSearch = await shown('input[aria-label="Search transactions"]').inputValue()
const finKept = await shown('.fin').getAttribute('data-mark')
check('Finance reopens on its section with the search kept, same DOM', finSection.includes('LEDGER') && finSearch === 'grocer' && finKept === 'kept', `${finSection} / "${finSearch}" / ${finKept}`)

await browser.close()
server.close()
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`)
process.exit(results.every((r) => r.ok) ? 0 : 1)
