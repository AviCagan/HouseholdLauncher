import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Whether a finished build is fit for the public repository: the app and
 * nothing else. The source lives in a private one, so a source map, a note or
 * a key that slipped into the output would give away what that is for.
 *
 *   node scripts/check-public.mjs <folder> [<app.apk>]
 *
 * A list of what may go out, not of what may not: a new kind of file is
 * stopped until somebody has looked at it. What it prints names the file and
 * the reason, never what was found in it.
 */

const ALLOWED = /\.(html|js|css|json|webmanifest|svg|png|webp|woff2?)$/
/**
 * And pdf.js's own fonts, for a PDF that names one of the fourteen every reader has and doesn't bring it. By their names, in their
 * folder: these fourteen and no other font. They are the files of the package `pdfjs-dist`, under standard_fonts.
 */
const PDF_FONTS = /^pdf\/(Foxit(Dingbats|Symbol|(Fixed|Serif)(Bold)?(Italic)?)\.pfb|LiberationSans-(Regular|Bold|Italic|BoldItalic)\.ttf)$/
/** The licences of those fonts and of pdf.js's two readers for scanned pages, which have to go wherever those go. All four by name. */
const PDF_LICENCES = /^pdf\/LICENSE_(FOXIT|LIBERATION|JBIG2|OPENJPEG)$/
const TEXT = /\.(html|js|css|json|webmanifest|svg)$/

const NOT_IN_TEXT = [
  ['a source map', /[#@]\s*sourceMappingURL=/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY|"private_key"\s*:/],
  ['a Supabase secret key', /\bsb_secret_[A-Za-z0-9_-]{8}|\bsbp_[a-f0-9]{20}/],
  ['a GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30}|\bgithub_pat_[A-Za-z0-9_]{30}/],
  ['a database address with its password', /postgres(ql)?:\/\/[^\s:@/]+:[^\s@/]+@/],
]

/** Never inside the APK either, whatever Android's own libraries put there. */
const NOT_IN_APK = /\.(map|sql|md|tsx?|java|kt|jks|keystore|pem)$|(^|\/)(google-services\.json|\.env[^/]*|\.git)/

/** The old kind of Supabase key says in itself who it is for. Only `anon` is meant to be read by everybody. */
function hasPrivilegedJwt(text) {
  for (const [, payload] of text.matchAll(/\beyJ[A-Za-z0-9_-]{10,}\.([A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{10,}/g)) {
    try {
      const { role } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
      if (role !== 'anon') return true
    } catch {
      return true
    }
  }
  return false
}

export function problemsIn(folder) {
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((e) => !e.isDirectory())
    .map((e) => path.relative(folder, path.join(e.parentPath, e.name)))
  if (!files.includes('index.html')) return ['index.html is missing: this is not a build']
  const out = []
  for (const file of files) {
    if (!ALLOWED.test(file) && !PDF_FONTS.test(file) && !PDF_LICENCES.test(file)) out.push(`${file}: not a kind of file the app is made of`)
    if (!TEXT.test(file) && !PDF_LICENCES.test(file)) continue
    const text = readFileSync(path.join(folder, file), 'utf8')
    for (const [what, pattern] of NOT_IN_TEXT) if (pattern.test(text)) out.push(`${file}: ${what}`)
    if (hasPrivilegedJwt(text)) out.push(`${file}: a key that is not the public one`)
  }
  return out
}

export const problemsInApk = (names) => names.filter((n) => NOT_IN_APK.test(n)).map((n) => `${n}: in the APK`)

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const [folder, apk] = process.argv.slice(2)
  if (!folder) {
    console.error('usage: check-public.mjs <folder> [<app.apk>]')
    process.exit(2)
  }
  const found = problemsIn(folder)
  if (apk) found.push(...problemsInApk(execFileSync('unzip', ['-Z1', apk], { maxBuffer: 1 << 26 }).toString().split('\n')))
  for (const p of found) console.error(`::error::${p}`)
  if (found.length > 0) process.exit(1)
  console.log('Only the finished app in it.')
}
