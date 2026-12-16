// The rules for household codes and for guessing at them.
//
// Plain functions with no Deno and no database, so the household function
// can ship them and the app's own test suite can check them
// (src/lib/signin-rules.test.ts).

/**
 * Fold a typed code to its canonical form.
 *
 * Someone reading a code off a note types "sunset 42", "Sunset-42" or
 * "SUNSET42" and means the same thing every time, so none of those may be a
 * wrong code. Normalising before hashing is what allows that without storing
 * the code itself to compare loosely against.
 */
export function normaliseCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/**
 * What a household code may look like, counted after normalising.
 *
 * Avi's call, Nov 26: people pick 4 digits, 6 digits, or letters and
 * numbers. The guess limit below is what keeps a 4-digit code from being
 * worked through: five tries per device per quarter hour, fifty for the
 * whole household. Nano's code is never typed by a person (it is made by
 * the server and pasted onto the brain), so it stays as long as a key.
 */
export type CodeFormat = 'digits4' | 'digits6' | 'letters'
export const CODE_FORMATS: readonly CodeFormat[] = ['digits4', 'digits6', 'letters']
export const LETTERS_MIN = 6
export const NANO_CODE_LENGTH = 40

/** Why a chosen code can't be used, or null when it can. */
export function codeProblem(raw: string, role: string | null | undefined): string | null {
  const code = normaliseCode(raw)
  if (role === 'agent') {
    return code.length >= NANO_CODE_LENGTH ? null : `Nano's code needs at least ${NANO_CODE_LENGTH} letters or numbers`
  }
  if (/^\d+$/.test(code)) {
    return code.length === 4 || code.length === 6 ? null : 'A number code is 4 or 6 digits'
  }
  if (code.length < LETTERS_MIN) return `A code with letters needs at least ${LETTERS_MIN} letters or numbers`
  return null
}

/** The format to make up a code in, from whatever the caller asked for. */
export function codeFormat(asked: unknown): CodeFormat {
  return CODE_FORMATS.includes(asked as CodeFormat) ? (asked as CodeFormat) : 'digits6'
}

/**
 * Make up a code. `bytes` is a source of random bytes (crypto in the
 * function, anything in a test). Digits use every byte below 250 so each
 * digit is equally likely; letters skip I, O, 0 and 1, which get read as
 * each other off a screen.
 */
export function makeCode(format: CodeFormat | 'nano', bytes: (n: number) => Uint8Array): string {
  if (format === 'digits4' || format === 'digits6') {
    const want = format === 'digits4' ? 4 : 6
    let out = ''
    while (out.length < want) {
      for (const b of bytes(want * 2)) {
        if (b < 250 && out.length < want) out += String(b % 10)
      }
    }
    return out
  }
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const length = format === 'nano' ? NANO_CODE_LENGTH : 8
  return [...bytes(length)].map((b) => alphabet[b % alphabet.length]).join('')
}

/*
  Guessing.

  Two limits, checked before a code is even looked at:

  - Per device: five wrong codes inside a quarter of an hour, then a wait
    until the oldest of those five is a quarter of an hour old. About twenty
    guesses an hour, which is nothing to someone who knows their code and
    mistypes it, and nothing to a guesser either.
  - Household-wide: fifty wrong codes inside a quarter of an hour from
    anywhere, then everyone waits the same way. A guesser who spreads over
    many addresses, or forges them, still meets this one.

  A device that is already signed in never comes here: its session renews
  itself. The cost of the household-wide limit is that someone hammering
  wrong codes can make a new phone wait to sign in, for a quarter of an
  hour at most after they stop.
*/
export const GUESS_WINDOW_MS = 15 * 60 * 1000
export const GUESSES_PER_CLIENT = 5
export const GUESSES_HOUSEHOLD = 50

/**
 * Seconds to wait before another guess, or 0 to go ahead.
 *
 * @param clientFailures this device's wrong codes inside the window, newest first
 * @param householdFailures wrong codes from anywhere inside the window, newest first
 */
export function guessWait(clientFailures: Date[], householdFailures: Date[], now: Date): number {
  const waitFor = (failures: Date[], limit: number) => {
    const recent = failures.filter((d) => now.getTime() - d.getTime() < GUESS_WINDOW_MS)
    if (recent.length < limit) return 0
    // The limit-th most recent failure is the one that has to age out.
    const gate = recent[limit - 1].getTime() + GUESS_WINDOW_MS
    return Math.max(1, Math.ceil((gate - now.getTime()) / 1000))
  }
  return Math.max(waitFor(clientFailures, GUESSES_PER_CLIENT), waitFor(householdFailures, GUESSES_HOUSEHOLD))
}

/** "Too many tries. Wait 3 minutes and try again." */
export function waitMessage(seconds: number): string {
  const minutes = Math.ceil(seconds / 60)
  const span = seconds < 60 ? 'a minute' : minutes === 1 ? '1 minute' : `${minutes} minutes`
  return `Too many wrong codes. Wait ${span} and try again.`
}

interface HeaderSource {
  get(name: string): string | null
}

const isPrivate = (ip: string) =>
  /^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i.test(ip)

/**
 * Which device is guessing, as far as the request can say.
 *
 * Cloudflare sets cf-connecting-ip itself and overwrites anything the caller
 * sent, so it is preferred. Failing that, the last public address in
 * x-forwarded-for: proxies append, so the end of the list is the hop the
 * platform saw, and the start is whatever the caller chose to write. Nothing
 * here is trusted for more than keeping one device's guesses together; the
 * household-wide limit doesn't depend on it.
 */
export function clientAddress(headers: HeaderSource): string {
  const cf = headers.get('cf-connecting-ip')?.trim()
  if (cf) return cf
  const hops = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean)
  for (let i = hops.length - 1; i >= 0; i--) {
    if (!isPrivate(hops[i])) return hops[i]
  }
  return headers.get('x-real-ip')?.trim() || 'unknown'
}

/*
  Nano's approvals.

  Nano is a member of the household (role `agent`) with none of an owner's
  powers. Adding people, changing what someone can open and setting codes
  are owner actions, and the household function does them for her only with
  an approval: a row she asked for, which Avi approved with a code from his
  authenticator, which names the one thing it allows, and which is used up
  by doing it. The database checks the code (nano_approve in 029_nano.sql);
  this decides whether an approval in hand covers the action asked for.
*/
export const APPROVAL_TTL_MS = 10 * 60 * 1000

export type ApprovalKind = 'delete' | 'update' | 'member' | 'access' | 'code'

export interface ApprovalRow {
  kind: ApprovalKind
  status: string
  approved_at: string | null
  target_profile: string | null
}

/** Which kind of approval a household action needs from Nano. */
export function approvalKindFor(action: string): ApprovalKind | null {
  switch (action) {
    case 'create-member':
    case 'update-member':
      return 'member'
    case 'set-access':
      return 'access'
    case 'set-code':
      return 'code'
    default:
      return null
  }
}

/** Why this approval doesn't cover this action, or null when it does. */
export function approvalProblem(
  approval: ApprovalRow | null,
  action: string,
  target: string | null,
  now: Date,
): string | null {
  const kind = approvalKindFor(action)
  if (!kind) return 'Nano can\'t do that'
  if (!approval) return 'That needs Avi\'s code first'
  if (approval.kind !== kind) return 'That approval was for something else'
  if (approval.status === 'used') return 'That approval has already been used'
  if (approval.status !== 'approved' || !approval.approved_at) return 'That needs Avi\'s code first'
  if (now.getTime() - new Date(approval.approved_at).getTime() > APPROVAL_TTL_MS) {
    return 'That approval ran out. Ask Avi again.'
  }
  // Adding someone has nobody to name yet; everything else names its person.
  if (action !== 'create-member' && approval.target_profile !== target) {
    return 'That approval was for someone else'
  }
  return null
}

// --- who may act as an owner -------------------------------------------------

/** The parts of a caller these rules look at. */
export interface CallerShape {
  /** True for the old shared sign-in (a session with no profile, while the hatch is open). */
  legacy: boolean
  profile: { role: string } | null
}

/**
 * An owner, signed in as themselves.
 *
 * The old shared sign-in is never one, even while its hatch is open. It used
 * to count as an owner here, for the bootstrap; that has gone through `pick`
 * (the old PIN as the household code, then the owner's own name) since
 * 030_household_code.sql, and leaving it in let any session with no profile
 * add an owner or set an owner's code while the hatch was open (the Dec 16
 * Finance re-review, M2).
 */
export function callerIsOwner(caller: CallerShape): boolean {
  return !caller.legacy && caller.profile?.role === 'owner'
}

/**
 * What the old shared sign-in may still ask of the household function: who
 * it is, so the app can send it to sign in as someone. Nothing that changes
 * anything.
 */
export const LEGACY_ACTIONS: readonly string[] = ['whoami']

export const legacyMayDo = (action: string): boolean => LEGACY_ACTIONS.includes(action)
