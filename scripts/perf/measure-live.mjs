/*
  Startup with a backend, timed against a fake one: how long a signed-in
  phone takes to show the home screen when the data has to come over the
  network, on a cold start and on the next launch.

    VITE_SUPABASE_URL=https://sampleproj.supabase.co \
    VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_sample npx vite build --outDir /tmp/live-dist
    node scripts/perf/measure-live.mjs --dist /tmp/live-dist --sample /tmp/sample.json \
      --latency 150 --runs 5 --label after

  The build must point at a made-up project host (as above). Every request
  the page makes is answered here or refused: REST reads return the sample
  rows after `latency` ms, the household Edge Function answers "whoami",
  writes are echoed back, the realtime socket is closed, and anything else is
  aborted. Nothing leaves the machine; no real project is involved.

  Timed, in the page's clock from navigation start, until the Things tile is
  on screen and fully opaque:
    first   a phone that has signed in but has never loaded data on this build
    next    the launch after that (what a phone does every morning)

  With --calendar 1, also: right after the next launch's home screen, a tap
  on the Calendar tile until its Today card is on screen (calendar).

  With --finance 1, also: right after the next launch's home screen, a tap
  on the Finance tile until the vault shows a balance (finance). Finance is
  in the saved copy (since round 2), so this needn't wait for the network.
  Then a look at the saved copy in IndexedDB: it must exist and hold the
  Finance rows (financeInCopy true), and the home tile's label must carry
  no amount (tileAmount false).
*/
import { chromium } from 'playwright'
import http from 'node:http'
import { readFileSync, existsSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, cur, i, all) => (cur.startsWith('--') ? [...acc, [cur.slice(2), all[i + 1]]] : acc), []),
)
const DISTS = (args.dist ?? 'dist').split(',').map((d) => path.resolve(d))
const SAMPLE = JSON.parse(readFileSync(args.sample ?? 'sample-db.json', 'utf8'))
const RUNS = Number(args.runs ?? 5)
const LATENCY = Number(args.latency ?? 150)
const HOST = args.host ?? 'sampleproj.supabase.co'
const CAL = args.calendar === '1'
const FIN = args.finance === '1'
const BASE = '/HouseholdLauncher/'
const ME = '11111111-1111-4111-8111-111111111111'
const OTHER = '22222222-2222-4222-8222-222222222222'
const now = new Date().toISOString()

// The two profiles and their settings the local seed would otherwise create.
SAMPLE.profiles = [
  { id: ME, slug: 'robin', display_name: 'Robin', avatar_emoji: '🦊', avatar_url: null, color_hex: '#7c5cff', created_at: now, role: 'owner', is_active: true },
  { id: OTHER, slug: 'casey', display_name: 'Casey', avatar_emoji: '🦋', avatar_url: null, color_hex: '#ff6ea9', created_at: now, role: 'owner', is_active: true },
]
SAMPLE.profile_settings = [ME, OTHER].map((id) => ({
  profile_id: id, theme_mode: 'system', accent_hex: '#7c5cff', font_scale: 1, haptic_intensity: 'off', haptic_events: {}, sound_enabled: false,
  reduce_motion: false, ios_native_switch: false, nav_app: 'google', notify_events: {}, recurrence_presets: [], phone_e164: null, updated_at: now,
}))
SAMPLE.household_settings = [{ singleton: true, home_label: 'Home', home_address: null, home_lat: null, home_lng: null, auto_clear_days: 7, calendar_token: null, calendar_alarm_minutes: 0, voice_token: null, updated_at: now }]

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.woff2': 'font/woff2', '.woff': 'font/woff', '.png': 'image/png', '.svg': 'image/svg+xml' }
function serve(dist) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (url.pathname.endsWith('__seed')) return res.end('<!doctype html>')
    let file = path.join(dist, url.pathname.slice(BASE.length) || 'index.html')
    if (!existsSync(file) || statSync(file).isDirectory()) file = path.join(dist, 'index.html')
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    res.end(readFileSync(file))
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)))
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))

async function fakeBackend(context) {
  await context.routeWebSocket(/.*/, (ws) => ws.close())
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.hostname === '127.0.0.1') return route.continue()
    if (url.hostname !== HOST) return route.abort()
    await wait(LATENCY)
    const method = route.request().method()
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (url.pathname.startsWith('/rest/v1/')) {
      const table = url.pathname.slice('/rest/v1/'.length)
      if (method === 'GET') return json(SAMPLE[table] ?? [])
      const body = route.request().postDataJSON?.() ?? {}
      return json(Array.isArray(body) ? body : [body], method === 'POST' ? 201 : 200)
    }
    if (url.pathname === '/functions/v1/household') return json({ profile: { id: ME, role: 'owner', display_name: 'Robin' }, legacy: false })
    return json({}, 200)
  })
}

const findTile = () => {
  const b = [...document.querySelectorAll('button,a')].find((x) => [...x.querySelectorAll('*')].some((c) => !c.children.length && c.textContent.trim() === 'Things'))
  if (!b) return false
  const r = b.getBoundingClientRect()
  let op = 1
  for (let n = b; n; n = n.parentElement) op *= Number(getComputedStyle(n).opacity)
  return r.width > 0 && op > 0.99
}

async function launch(page, origin) {
  await page.goto(`${origin}${BASE}`, { waitUntil: 'commit' })
  await page.waitForFunction(findTile, null, { polling: 'raf', timeout: 30000 })
  return page.evaluate(() => performance.now())
}

async function oneRun(browser, origin) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
  await fakeBackend(context)
  const page = await context.newPage()
  await page.goto(`${origin}${BASE}__seed`)
  await page.evaluate(
    ({ me, host }) => {
      const exp = Math.floor(Date.now() / 1000) + 3600
      localStorage.setItem(`sb-${host.split('.')[0]}-auth-token`, JSON.stringify({
        access_token: 'sample.access.token', refresh_token: 'sample-refresh', expires_in: 3600, expires_at: exp, token_type: 'bearer',
        user: { id: 'sample-user', aud: 'authenticated', role: 'authenticated', email: 'sample@example.invalid', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() },
      }))
      localStorage.setItem('things:profile', me)
      localStorage.setItem(`things.tour.v1.${me}`, 'yes')
    },
    { me: ME, host: HOST },
  )
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const first = await launch(page, origin)
  await page.waitForTimeout(2500) // long enough for a saved copy to be written, if the build keeps one
  const next = await launch(page, origin)
  let calendar
  if (CAL) {
    const t0 = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === 'Calendar')
      b.click()
      return performance.now()
    })
    await page.waitForFunction(
      () => [...document.querySelectorAll('.mk div')].some((el) => el.offsetParent !== null && /^TODAY · /.test(el.textContent ?? '') && el.children.length === 0),
      null,
      { polling: 'raf', timeout: 30000 },
    )
    calendar = (await page.evaluate(() => performance.now())) - t0
  }
  let finance, financeInCopy, copySaved, tileAmount
  if (FIN) {
    const t0 = await page.evaluate(() => {
      const b = [...document.querySelectorAll('button')].find((x) => (x.getAttribute('aria-label') ?? '').startsWith('Finance'))
      window.__finTileLabel = b.getAttribute('aria-label')
      b.click()
      return performance.now()
    })
    await page.waitForFunction(
      () => [...document.querySelectorAll('.fin-vault .fin-deco')].some((el) => el.offsetParent !== null && /^\$/.test((el.textContent ?? '').trim())),
      null,
      { polling: 'raf', timeout: 30000 },
    )
    finance = (await page.evaluate(() => performance.now())) - t0
    await page.waitForTimeout(2500) // the copy is rewritten a second or so after the store settles
    const copy = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const o = indexedDB.open('keyval-store')
          o.onsuccess = () => {
            const r = o.result.transaction('keyval').objectStore('keyval').get('launcher:cache:v1')
            r.onsuccess = () => {
              const text = JSON.stringify(r.result ?? null)
              resolve({ saved: !!r.result, fin: /fin_|"balance_cents"|"source_ref"/.test(text) })
            }
            r.onerror = () => resolve({ saved: false, fin: false })
          }
          o.onerror = () => resolve({ saved: false, fin: false })
        }),
    )
    copySaved = copy.saved
    financeInCopy = copy.fin
    tileAmount = await page.evaluate(() => /\$|\d{2,}/.test(window.__finTileLabel ?? ''))
  }
  await context.close()
  return { first, next, calendar, finance, financeInCopy, copySaved, tileAmount }
}

const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return Math.round(s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2)
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-background-networking', '--disable-component-update'] })
const servers = await Promise.all(DISTS.map(serve))
const results = DISTS.map(() => [])
// Interleaved, so drift on a shared machine hits every build alike.
for (let i = 0; i < RUNS; i++) {
  for (let d = 0; d < DISTS.length; d++) results[d].push(await oneRun(browser, `http://127.0.0.1:${servers[d].address().port}`))
  process.stderr.write(`run ${i + 1}/${RUNS}\n`)
}
await browser.close()
servers.forEach((s) => s.close())
const out = DISTS.map((dist, d) => ({
  dist,
  latencyMs: LATENCY,
  runs: RUNS,
  median_ms: {
    first: med(results[d].map((r) => r.first)),
    next: med(results[d].map((r) => r.next)),
    ...(CAL ? { calendar: med(results[d].map((r) => r.calendar)) } : {}),
    ...(FIN ? { finance: med(results[d].map((r) => r.finance)) } : {}),
  },
  ...(FIN
    ? {
        copySavedEveryRun: results[d].every((r) => r.copySaved),
        financeInCopyEveryRun: results[d].every((r) => r.financeInCopy),
        tileAmountAnyRun: results[d].some((r) => r.tileAmount),
      }
    : {}),
  raw: results[d],
}))
if (args.out) writeFileSync(args.out, JSON.stringify(out, null, 2))
for (const o of out) {
  console.log(
    `${path.basename(o.dist)}  latency ${LATENCY} ms  first ${o.median_ms.first} ms  next ${o.median_ms.next} ms${CAL ? `  calendar ${o.median_ms.calendar} ms` : ''}` +
      (FIN ? `  finance ${o.median_ms.finance} ms  copy saved ${o.copySavedEveryRun}  finance in copy ${o.financeInCopyEveryRun}  amount on tile ${o.tileAmountAnyRun}` : ''),
  )
}
