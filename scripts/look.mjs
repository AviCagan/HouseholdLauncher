import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, inflateRawSync } from 'node:zlib'
import { problemsIn, problemsInApk } from './check-public.mjs'

/**
 * What a finished build has to be before it is signed.
 *
 *   look.mjs next <next.json>                      prints number, files and publish for the shell
 *   look.mjs files <folder> <number> <publish>     LIVE: version.json as it is out. BEFORE: next.json before this change
 *
 * It runs on the machine that builds as well, before anything is sent. What it
 * prints names a file and a reason, never what is in it.
 */

const PACKAGE = 'com.avicagan.household'
/** Build 67 was the last one that was built here. Phones refuse a lower number. */
export const FLOOR = 67

const parse = (text) => { try { return JSON.parse(text) } catch { return null } }
const whole = (n) => Number.isInteger(n) && n > 0 && n < 2_000_000_000

export function readNext(text) {
  const n = parse(text)
  if (n === null || typeof n !== 'object' || Array.isArray(n)) return 'next.json is not readable'
  if (Object.keys(n).sort().join() !== 'files,number,publish') return 'next.json has number, files and publish, and nothing else'
  if (!whole(n.number)) return 'the number is not a whole number'
  if (typeof n.files !== 'string' || !/^[0-9a-f]{40}$/.test(n.files)) return 'files is not a commit'
  if (typeof n.publish !== 'boolean') return 'publish is true or false'
  return n
}

/** Why this number can't be used, or nothing. */
export function numberProblem(number, live, before) {
  const out = parse(live)?.versionCode
  const asked = parse(before)?.number
  if (live && !whole(out)) return "the version.json that is out can't be read, so no number is safe"
  const last = Math.max(FLOOR, whole(out) ? out : 0)
  if (number <= last) return `build ${last} is out already, and ${number} isn't higher`
  if (whole(asked) && number < asked) return `build ${asked} was asked for before, and ${number} is lower`
  return ''
}

/** Said, and no reason to stop, because it may be meant: phones only take an update over the air that was built for the native part they have. */
export const otherNative = (live, stamp) => { const was = parse(live)?.native, is = parse(stamp)?.native; return was && was !== is ? `its native part (${is}) is another one than in the build that is out (${was}): phones get this one only as an app that is installed` : '' }

/** aapt2's answers about the app, in plain words. */
export function readBadging(text) {
  const p = /^package: name='([^']*)' versionCode='(\d+)' versionName='([^']*)'/m.exec(text)
  return { name: p?.[1] ?? '', code: Number(p?.[2] ?? 0), version: p?.[3] ?? '', debuggable: /^application-debuggable/m.test(text) }
}

export function problemsWith({ badging, resources, names, app, web, number }) {
  const out = []
  const a = readBadging(badging)
  if (a.name !== PACKAGE) out.push(`the app calls itself '${a.name}'`)
  if (a.code !== number) out.push(`the app says build ${a.code}, and this is ${number}`)
  if (a.debuggable) out.push('the app can be debugged')
  // Without these it never hears of a notification, and asking for one ends it.
  for (const s of ['google_app_id', 'gcm_defaultSenderId', 'google_api_key', 'project_id']) if (!resources.includes(`string/${s}`)) out.push(`the app has no ${s}: no notifications`)
  if (names.some((n) => /^META-INF\/.*\.(RSA|DSA|EC|SF)$/.test(n))) out.push('the app is signed already')
  out.push(...problemsInApk(names))
  const stamps = [['the app', app], ['the web app', web]].map(([what, folder]) => {
    out.push(...problemsIn(folder).map((p) => `${what}: ${p}`))
    const f = path.join(folder, 'build.json')
    const stamp = existsSync(f) ? parse(readFileSync(f, 'utf8')) : null
    if (!stamp) { out.push(`${what}: no build.json`); return {} }
    if (stamp.run !== String(number)) out.push(`${what}: its bundle says build '${stamp.run}', and this is ${number}`)
    const js = readdirSync(path.join(folder, 'assets')).filter((n) => n.endsWith('.js')).map((n) => readFileSync(path.join(folder, 'assets', n), 'utf8'))
    if (js.some((t) => t.includes('Test, made-up logins'))) out.push(`${what}: it is the Vault's test app`)
    if (!js.some((t) => /https:\/\/[a-z0-9]{20}\.supabase\.co/.test(t))) out.push(`${what}: it knows no database`)
    return stamp
  })
  if (!/^[0-9a-f]{7}$/.test(stamps[0].sha ?? '') || stamps[0].sha !== stamps[1].sha) out.push('the app and the web app are not from one commit')
  if (stamps[0].native !== stamps[1].native) out.push('the app and the web app were built for different native parts')
  if (a.version !== `1.0.${number}-${stamps[0].sha}`) out.push(`the app's name for itself is ${a.version}`)
  const index = path.join(web, 'index.html')
  if (existsSync(index) && !readFileSync(index, 'utf8').includes('"/HouseholdLauncher/assets/')) out.push('the web app was built for another address')
  return out
}

/**
 * What is in an APK, by its own list. It is a zip, and Windows has no unzip.
 * One that is put together in another way than Android does is refused.
 */
export function readZip(buf) {
  const no = (why) => { throw new Error(`the app can't be read: ${why}`) }
  let end = buf.length - 22
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--
  if (end < 0) no('no list')
  const count = buf.readUInt16LE(end + 10)
  let at = buf.readUInt32LE(end + 16)
  if (count === 0xffff || at === 0xffffffff) no('too big')
  const out = new Map()
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(at) !== 0x02014b50) no('a broken list')
    const [kind, crc, packed, size, n, x, c, local] = [buf.readUInt16LE(at + 10), buf.readUInt32LE(at + 16), buf.readUInt32LE(at + 20), buf.readUInt32LE(at + 24), buf.readUInt16LE(at + 28), buf.readUInt16LE(at + 30), buf.readUInt16LE(at + 32), buf.readUInt32LE(at + 42)]
    const name = buf.toString('utf8', at + 46, at + 46 + n)
    if (out.has(name)) no(`${name} is there twice`)
    if (name.startsWith('/') || name.includes('\\') || name.split('/').includes('..')) no('a name that leaves its folder')
    out.set(name, () => {
      if (buf.readUInt32LE(local) !== 0x04034b50) no(name)
      const from = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
      const raw = buf.subarray(from, from + packed)
      const data = kind === 0 ? raw : kind === 8 ? inflateRawSync(raw) : no(name)
      if (data.length !== size || crc32(data) !== crc) no(`${name} is damaged`)
      return data
    })
    at += 46 + n + x + c
  }
  return out
}

/** The newest build tools there are, or whatever answers by that name. */
export function tool(name) {
  const all = path.join(process.env.ANDROID_HOME ?? '', 'build-tools')
  if (!process.env.ANDROID_HOME || !existsSync(all)) return name
  const newest = readdirSync(all).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1)
  const at = path.join(all, newest ?? '', name)
  return existsSync(at) ? at : existsSync(`${at}.exe`) ? `${at}.exe` : name
}

export function look(folder, number, publish) {
  const there = readdirSync(folder).sort().join()
  if (there !== 'app-unsigned.apk,web') return [`the build holds ${there}, and not the app and the folder web alone`]
  const problem = publish ? numberProblem(number, process.env.LIVE, process.env.BEFORE) : ''
  const apk = path.resolve(folder, 'app-unsigned.apk')
  const said = (...args) => execFileSync(tool('aapt2'), args, { maxBuffer: 1 << 28 }).toString()
  const unpacked = mkdtempSync(path.join(os.tmpdir(), 'app-'))
  try {
    const zip = readZip(readFileSync(apk))
    for (const [name, data] of zip) {
      if (!name.startsWith('assets/public/') || name.endsWith('/')) continue
      mkdirSync(path.dirname(path.join(unpacked, name)), { recursive: true })
      writeFileSync(path.join(unpacked, name), data())
    }
    return [...(problem ? [problem] : []), ...problemsWith({ badging: said('dump', 'badging', apk), resources: said('dump', 'resources', apk), names: [...zip.keys()], app: path.join(unpacked, 'assets/public'), web: path.join(folder, 'web'), number })]
  } finally {
    rmSync(unpacked, { recursive: true, force: true })
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [what, at, number, publish] = process.argv.slice(2)
  const stop = (list) => { for (const p of list) console.error(`::error::${p}`); process.exit(1) }
  if (what === 'next') {
    const n = readNext(readFileSync(at, 'utf8'))
    if (typeof n === 'string') stop([n])
    console.log(`number=${n.number} files=${n.files} publish=${n.publish}`)
  } else if (what === 'files' && whole(Number(number))) {
    const found = look(at, Number(number), publish === 'true')
    if (found.length > 0) stop(found)
    const other = otherNative(process.env.LIVE, readFileSync(path.join(at, 'web/build.json'), 'utf8'))
    if (other) console.log(`::warning::Build ${number}: ${other}`)
    console.log(`Build ${number}: the app and nothing else.`)
  } else {
    console.error('usage: look.mjs next <next.json> | files <folder> <number> <publish>')
    process.exit(2)
  }
}
