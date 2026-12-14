/*
  Speed harness: how long the launcher takes to show home, open each app, go
  back, reopen it, and switch tabs — in headless Chrome, on made-up data.

    node scripts/perf/measure.mjs --dist before-dist,after-dist --sample /tmp/sample.json \
      --runs 5 --out /tmp/result.json

  Several builds (comma-separated) are run interleaved — one run of each in
  turn — so a busy, shared machine slows them all alike.

  The build must be a local-only one (VITE_LOCAL_ONLY=1): the harness never
  talks to a backend. Before each run it puts the sample database into a
  fresh browser profile's IndexedDB, exactly where the local adapter keeps
  its rows, so every run starts cold (no HTTP cache, no warm IndexedDB) with
  the same data.

  What is timed, in the page's own clock:
    home.first     navigation start → the Things tile is on screen
    home.settled   … and every finite animation on the page has finished
    <app>.open     tap on the tile → the app's root is on screen and settled
    <app>.back     tap on the app's way back → home settled again
    <app>.reopen   the second tap on the same tile → settled
    tab.<a>-><b>   tap on a tab → that tab's content settled (Things, Finance)

  "Settled" is strict on purpose: the element and all its ancestors at full
  opacity, nothing finite still animating, held for three frames — so a
  cross-fade that waits for its exit is counted in full.

  CPU is throttled 4x (Chrome DevTools' "mid-tier mobile") at 390x844, DPR 2.
*/
import { chromium } from 'playwright'
import http from 'node:http'
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
)
const DISTS = (args.dist ?? 'dist').split(',').map((d) => path.resolve(d))
const SAMPLE = readFileSync(args.sample ?? 'sample-db.json', 'utf8')
const RUNS = Number(args.runs ?? 5)
const LABEL = args.label ?? 'run'
const THROTTLE = Number(args.throttle ?? 4)
const BASE = '/HouseholdLauncher/'
const ME = '11111111-1111-4111-8111-111111111111'

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }

function serve(DIST) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname === `${BASE}__seed`) {
      res.writeHead(200, { 'content-type': 'text/html' })
      return res.end('<!doctype html><title>seed</title>')
    }
    let rel = url.pathname.startsWith(BASE) ? url.pathname.slice(BASE.length) : url.pathname.slice(1)
    let file = path.join(DIST, rel || 'index.html')
    if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(readFileSync(file))
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

/* Injected into every page: finders and the settled test. */
const HELPERS = `
window.__hl = {
  text(el) { return (el.textContent || '').replace(/\\s+/g, ' ').trim().toLowerCase() },
  visible(el) {
    if (!el || !el.isConnected) return false
    const r = el.getBoundingClientRect()
    if (r.width === 0 || r.height === 0) return false
    if (r.right <= 0 || r.left >= innerWidth || r.bottom <= 0 || r.top >= innerHeight) return false
    for (let n = el; n && n !== document.documentElement; n = n.parentElement) {
      const cs = getComputedStyle(n)
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) < 0.999) return false
      if (n.hidden || n.inert) return false
    }
    return true
  },
  calm() {
    return !document.getAnimations().some((a) => {
      if (a.playState !== 'running') return false
      const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null
      return !(t && t.iterations === Infinity)
    })
  },
  tile(name) {
    name = name.toLowerCase()
    const all = [...document.querySelectorAll('button, a, [role=button]')]
    return all.find((b) => [...b.querySelectorAll('*')].some((c) => c.children.length === 0 && __hl.text(c) === name) && __hl.visible(b)) || null
  },
  byLabel(labels) {
    for (const l of labels) {
      const el = [...document.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === l && __hl.visible(e))
      if (el) return el
    }
    return null
  },
  heading(text) {
    text = text.toLowerCase()
    return [...document.querySelectorAll('h1, h2')].find((h) => __hl.text(h).startsWith(text) && __hl.visible(h)) || null
  },
  /** Resolves when find() is visible and the page is calm for 3 frames: [first, settled]. */
  until(find, timeout = 15000) {
    const t0 = performance.now()
    let first = null, calmFrames = 0
    return new Promise((resolve, reject) => {
      const tick = () => {
        const el = find()
        const now = performance.now()
        if (el && first === null && el.isConnected && el.getBoundingClientRect().width > 0) first = now
        if (el && __hl.visible(el) && __hl.calm()) {
          calmFrames++
          if (calmFrames >= 3) return resolve([first ?? now, now])
        } else calmFrames = 0
        if (now - t0 > timeout) return reject(new Error('timeout waiting for ' + find))
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
  },
}
`

const APPS = [
  { id: 'things', tile: 'Things', root: () => document.querySelector('.things') },
  { id: 'meals', tile: 'Meals', root: () => document.querySelector('.meals') },
  { id: 'owe', tile: 'Owe & Owed', root: () => __hl.heading('Owe & Owed') },
  { id: 'finance', tile: 'Finance', root: () => document.querySelector('.fin-vault') },
  { id: 'watched', tile: 'Watched', root: () => document.querySelector('.tv') },
  { id: 'inventory', tile: 'Inventory', root: () => document.querySelector('.inv') },
  { id: 'encyclopedia', tile: 'A&J Encyclopedia', root: () => document.querySelector('.lex') },
  { id: 'mikvah', tile: 'Calendar', root: () => document.querySelector('.mk-root') },
]
// --apps things,owe: time only these (in this order of the list above), for a re-run of touched screens.
const RUN_APPS = args.apps ? APPS.filter((a) => args.apps.split(',').includes(a.id)) : APPS
const BACK_LABELS = ['Back to the launcher', 'Back to home', 'Home']
const homeFind = () => __hl.tile('Things')

async function oneRun(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
  await context.addInitScript(HELPERS)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))

  await page.goto(`${origin}${BASE}__seed`)
  await page.evaluate(
    async ({ sample, me }) => {
      await new Promise((resolve, reject) => {
        const open = indexedDB.open('keyval-store', 1)
        open.onupgradeneeded = () => open.result.createObjectStore('keyval')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('keyval', 'readwrite')
          tx.objectStore('keyval').put(JSON.parse(sample), 'things:local:v1')
          tx.oncomplete = () => {
            open.result.close()
            resolve()
          }
          tx.onerror = () => reject(tx.error)
        }
      })
      localStorage.setItem('things:profile', me)
      localStorage.setItem(`things.tour.v1.${me}`, 'yes')
    },
    { sample: SAMPLE, me: ME },
  )

  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

  const out = {}
  await page.goto(`${origin}${BASE}`, { waitUntil: 'commit' })
  const [hf, hs] = await page.evaluate(`__hl.until(${homeFind.toString()})`)
  out['home.first'] = hf
  out['home.settled'] = hs

  /*
    A real mouse click at the element's centre (pointerdown, pointerup,
    click), timed from the pointerdown the page itself sees. Polling starts
    before the click, so "first" is when the target really appeared.
  */
  const tap = async (findSrc, doneSrc) => {
    const box = await page.evaluate(`(() => {
      const el = (${findSrc})()
      if (!el) return null
      el.scrollIntoView({ block: 'nearest' })
      const r = el.getBoundingClientRect()
      window.__t0 = null
      window.addEventListener('pointerdown', () => { window.__t0 = performance.now() }, { capture: true, once: true })
      window.__done = __hl.until(${doneSrc})
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    })()`)
    if (!box) throw new Error(`nothing to tap: ${findSrc}`)
    await page.mouse.click(box.x, box.y)
    return page.evaluate(`window.__done.then(([f, s]) => [Math.max(0, f - window.__t0), s - window.__t0])`)
  }

  for (const app of RUN_APPS) {
    await page.waitForTimeout(600)
    const tileSrc = `() => __hl.tile(${JSON.stringify(app.tile)})`
    const [o1, o2] = await tap(tileSrc, app.root.toString())
    out[`${app.id}.open.first`] = o1
    out[`${app.id}.open`] = o2

    if (app.id === 'things') {
      await page.waitForTimeout(300)
      const tab = (label) => `() => [...document.querySelectorAll('nav button, nav a')].find((b) => __hl.text(b).startsWith(${JSON.stringify(label.toLowerCase())}) && __hl.visible(b))`
      out['tab.todo->shopping'] = (await tap(tab('Shopping'), `() => __hl.heading('Shopping')`))[1]
      await page.waitForTimeout(300)
      out['tab.shopping->todo'] = (await tap(tab('To-do'), `() => __hl.heading('To-do')`))[1]
      await page.waitForTimeout(300)
    }

    if (app.id === 'finance') {
      await page.waitForTimeout(300)
      const tab = (label) => `() => [...document.querySelectorAll('nav[aria-label="Finance sections"] button')].find((b) => __hl.text(b).startsWith(${JSON.stringify(label.toLowerCase())}) && __hl.visible(b))`
      out['tab.vault->ledger'] = (await tap(tab('Ledger'), `() => document.querySelector('.fin-ledger .fin-row')`))[1]
      await page.waitForTimeout(300)
      out['tab.ledger->vault'] = (await tap(tab('Vault'), `() => document.querySelector('.fin-vault')`))[1]
      await page.waitForTimeout(300)
    }

    await page.waitForTimeout(300)
    out[`${app.id}.back`] = (await tap(`() => __hl.byLabel(${JSON.stringify(BACK_LABELS)})`, homeFind.toString()))[1]
    await page.waitForTimeout(600)
    out[`${app.id}.reopen`] = (await tap(tileSrc, app.root.toString()))[1]
    await page.waitForTimeout(300)
    await tap(`() => __hl.byLabel(${JSON.stringify(BACK_LABELS)})`, homeFind.toString())
  }

  await context.close()
  return { out, errors }
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}

const browser = await chromium.launch({ executablePath: args.chrome ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--no-first-run', '--disable-default-apps'] })
const servers = await Promise.all(DISTS.map(serve))
const runs = DISTS.map(() => [])
const errors = DISTS.map(() => new Set())
for (let i = 0; i < RUNS; i++) {
  for (let d = 0; d < DISTS.length; d++) {
    const r = await oneRun(browser, `http://127.0.0.1:${servers[d].address().port}`)
    runs[d].push(r.out)
    r.errors.forEach((e) => errors[d].add(e))
  }
  process.stderr.write(`${LABEL} run ${i + 1}/${RUNS} done\n`)
}
await browser.close()
servers.forEach((s) => s.close())

const result = DISTS.map((dist, d) => {
  const keys = Object.keys(runs[d][0])
  return {
    dist,
    runs: RUNS,
    throttle: THROTTLE,
    median_ms: Object.fromEntries(keys.map((k) => [k, Math.round(median(runs[d].map((r) => r[k])))])),
    raw: runs[d],
    pageErrors: [...errors[d]],
  }
})
if (args.out) writeFileSync(args.out, JSON.stringify(result, null, 2))
console.log(JSON.stringify(result.map(({ dist, median_ms, pageErrors }) => ({ dist: path.basename(dist), median_ms, pageErrors })), null, 2))
