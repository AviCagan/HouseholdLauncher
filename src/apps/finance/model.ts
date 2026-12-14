import type {
  FinAccount,
  FinAccountKind,
  FinAlert,
  FinAlertSeen,
  FinInstitution,
  FinSettings,
  FinTransaction,
} from '@/data/types'

/**
 * Finance, worked out from the rows: totals, the ledger's days and filters,
 * this month against last, and what each alert says. Pure and dated by an
 * injected `now`, so every line can be tested against fixed data — and kept
 * free of React and of the app's screens, because the home tile reads it too.
 *
 * Amounts are integer cents throughout. A transaction is signed (negative is
 * money out). An account's balance is as the bank states it, so a card's is
 * what is owed; `heldCents` turns that into the household's side of it.
 */

export const BANK: Record<FinInstitution, string> = { chase: 'Chase', td: 'TD' }
export const KIND: Record<FinAccountKind, string> = { checking: 'Checking', savings: 'Savings', credit_card: 'Credit card' }

/** The categories offered when fixing one. Nano may use others; they're offered too once they exist. */
export const CATEGORIES = [
  'Groceries',
  'Dining',
  'Shopping',
  'Bills & utilities',
  'Subscriptions',
  'Transport',
  'Health',
  'Home',
  'Entertainment',
  'Travel',
  'Fees',
  'Income',
  'Transfers',
  'Other',
] as const

export const UNCATEGORIZED = 'Uncategorized'

/** Money that moves but isn't spent: between the household's own accounts, or coming in. */
export const NOT_SPENDING = new Set(['Transfers', 'Income'])

/** The same rule as the database's category check, so a bad one never leaves the phone. */
export const isCategory = (c: string): boolean => /^[A-Za-z][A-Za-z &/'-]{0,29}$/.test(c)

export const DEFAULT_SETTINGS: Pick<FinSettings, 'alert_over_cents' | 'low_balance_cents'> = {
  alert_over_cents: 50_000,
  low_balance_cents: 10_000,
}

// --- money ---------------------------------------------------------------------

const MINUS = '−'

/**
 * "$1,240.00", "−$1,486.10", "+$2,100.00" with `sign`. `whole` drops the
 * cents ("$8,412") for the places that have no room for them.
 */
export function money(cents: number, opts: { sign?: boolean; whole?: boolean } = {}): string {
  const abs = Math.abs(cents) / 100
  const body = abs.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: opts.whole ? 0 : 2,
    maximumFractionDigits: opts.whole ? 0 : 2,
  })
  if (cents < 0) return `${MINUS}${body}`
  if (opts.sign && cents > 0) return `+${body}`
  return body
}

/** Parse a typed amount ("500", "$1,250.50") to cents; null when it isn't one. */
export function parseDollars(input: string): number | null {
  const cleaned = input.replace(/[$,\s]/g, '')
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
  return Math.round(Number(cleaned) * 100)
}

// --- accounts ------------------------------------------------------------------

/** The household's side of a balance: what's in an account, or minus what a card owes. */
export function heldCents(a: Pick<FinAccount, 'kind' | 'balance_cents'>): number | null {
  if (a.balance_cents == null) return null
  return a.kind === 'credit_card' ? -a.balance_cents : a.balance_cents
}

const KIND_ORDER: Record<FinAccountKind, number> = { checking: 0, savings: 1, credit_card: 2 }

/** Checking, then savings, then cards; Chase before TD; then by name. */
export function sortAccounts(accounts: FinAccount[]): FinAccount[] {
  return [...accounts].sort(
    (a, b) =>
      KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
      a.institution.localeCompare(b.institution) ||
      a.nickname.localeCompare(b.nickname),
  )
}

export interface VaultTotals {
  /** Checking and savings together; null when none has a balance yet. */
  cash: number | null
  /** What the cards owe, as a positive number. */
  owed: number
  /** Cash less what the cards owe; null without cash. */
  net: number | null
  hasCards: boolean
}

/** The vault's figures, from the accounts on show (hidden ones are left out). */
export function vaultTotals(accounts: FinAccount[]): VaultTotals {
  let cash: number | null = null
  let owed = 0
  let hasCards = false
  for (const a of accounts) {
    if (a.hidden) continue
    if (a.kind === 'credit_card') {
      hasCards = true
      owed += a.balance_cents ?? 0
    } else if (a.balance_cents != null) {
      cash = (cash ?? 0) + a.balance_cents
    }
  }
  return { cash, owed, net: cash == null ? null : cash - owed, hasCards }
}

/** When Nano last saw a balance, across the accounts on show. */
export function lastChecked(accounts: FinAccount[]): string | null {
  let newest: string | null = null
  for (const a of accounts) if (!a.hidden && a.balance_at && (!newest || a.balance_at > newest)) newest = a.balance_at
  return newest
}

/** "Chase & TD", "Chase", or "your banks" — the banks the accounts on show are at. */
export function banksLine(accounts: FinAccount[]): string {
  const banks = (['chase', 'td'] as const).filter((b) => accounts.some((a) => !a.hidden && a.institution === b))
  return banks.length ? banks.map((b) => BANK[b]).join(' & ') : 'Chase & TD'
}

export const accountTag = (a: Pick<FinAccount, 'last4'>): string => `••${a.last4}`

// --- time ----------------------------------------------------------------------

const DAY = 86_400_000
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "just now", "6 min ago", "3 h ago", "yesterday", "4 days ago", "Nov 3". */
export function ago(iso: string, now: Date): string {
  const t = new Date(iso).getTime()
  const mins = Math.round((now.getTime() - t) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  const days = Math.round((startOfDay(now) - startOfDay(new Date(t))) / DAY)
  if (days === 0) return `${Math.floor(mins / 60)} h ago`
  if (days === 1) return 'yesterday'
  if (days < 7) return `${days} days ago`
  return shortDate(new Date(t), now)
}

function shortDate(d: Date, now: Date): string {
  const md = `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}`
  return d.getFullYear() === now.getFullYear() ? md : `${md}, ${d.getFullYear()}`
}

/** A day heading in the ledger: "Today", "Yesterday", "Monday", "Dec 3". */
export function dayLabel(iso: string, now: Date): string {
  const d = new Date(iso)
  const days = Math.round((startOfDay(now) - startOfDay(d)) / DAY)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days > 1 && days < 7) return WEEKDAYS[d.getDay()]
  return shortDate(d, now)
}

/** "today", "yesterday", "Monday", "Dec 3" — the same, inside a sentence. */
export const whenLine = (iso: string, now: Date): string => {
  const label = dayLabel(iso, now)
  return label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : label
}

/** "Dec 14, 2:05 PM" for the details sheet. */
export function fullWhen(iso: string): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  return `${MONTHS[d.getMonth()].slice(0, 3)} ${d.getDate()}, ${d.getFullYear()} · ${time}`
}

export const monthName = (d: Date): string => MONTHS[d.getMonth()]

// --- the ledger ----------------------------------------------------------------

export interface LedgerFilter {
  query: string
  accountId: string | null
  /** A category name, UNCATEGORIZED, or null for all. */
  category: string | null
}

export const NO_FILTER: LedgerFilter = { query: '', accountId: null, category: null }

export const categoryOf = (t: Pick<FinTransaction, 'category'>): string => t.category ?? UNCATEGORIZED

/** Newest first; ties keep the newest-added first. */
export function newestFirst(txns: FinTransaction[]): FinTransaction[] {
  return [...txns].sort((a, b) => b.posted_at.localeCompare(a.posted_at) || b.created_at.localeCompare(a.created_at))
}

/**
 * The ledger after the search and the filters. The search matches the
 * merchant, the note, the category, the account's name or last 4, and an
 * amount typed as dollars ("42.10", "1240").
 */
export function filterLedger(txns: FinTransaction[], accounts: FinAccount[], f: LedgerFilter): FinTransaction[] {
  const q = f.query.trim().toLowerCase()
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const amount = q ? parseDollars(q) : null
  return newestFirst(txns).filter((t) => {
    if (f.accountId && t.account_id !== f.accountId) return false
    if (f.category && categoryOf(t) !== f.category) return false
    if (!q) return true
    const acct = byId.get(t.account_id)
    if (amount !== null && Math.abs(t.amount_cents) === amount) return true
    const hay = [t.merchant, t.description ?? '', categoryOf(t), acct?.nickname ?? '', acct?.last4 ?? ''].join(' ').toLowerCase()
    return q.split(/\s+/).every((word) => hay.includes(word))
  })
}

export interface LedgerDay {
  key: string
  label: string
  items: FinTransaction[]
  /** Money out that day, as a positive number (transfers left out). */
  out: number
}

/** Rows already newest first, in days. */
export function groupByDay(txns: FinTransaction[], now: Date): LedgerDay[] {
  const days: LedgerDay[] = []
  for (const t of txns) {
    const d = new Date(t.posted_at)
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
    let day = days[days.length - 1]
    if (!day || day.key !== key) {
      day = { key, label: dayLabel(t.posted_at, now), items: [], out: 0 }
      days.push(day)
    }
    day.items.push(t)
    if (t.amount_cents < 0 && !NOT_SPENDING.has(categoryOf(t))) day.out += -t.amount_cents
  }
  return days
}

/** Money in and out across rows, for the line over the results. */
export function sums(txns: FinTransaction[]): { out: number; in: number } {
  let out = 0
  let inn = 0
  for (const t of txns) {
    if (t.amount_cents < 0) out += -t.amount_cents
    else inn += t.amount_cents
  }
  return { out, in: inn }
}

/** Every category in use plus the standard ones, standard first. */
export function categoryChoices(txns: FinTransaction[]): string[] {
  const extra = new Set<string>()
  for (const t of txns) if (t.category && !(CATEGORIES as readonly string[]).includes(t.category)) extra.add(t.category)
  return [...CATEGORIES, ...[...extra].sort()]
}

/** The categories the ledger can filter by: those in use, most used first, Uncategorized last. */
export function categoriesInUse(txns: FinTransaction[]): string[] {
  const counts = new Map<string, number>()
  for (const t of txns) counts.set(categoryOf(t), (counts.get(categoryOf(t)) ?? 0) + 1)
  return [...counts.entries()]
    .sort((a, b) => (a[0] === UNCATEGORIZED ? 1 : 0) - (b[0] === UNCATEGORIZED ? 1 : 0) || b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([c]) => c)
}

// --- this month ----------------------------------------------------------------

export interface MonthRow {
  category: string
  /** Spent this month so far, cents. */
  now: number
  /** Spent in the whole of last month, cents. */
  last: number
}

export interface MonthView {
  month: string
  lastMonth: string
  rows: MonthRow[]
  totalNow: number
  totalLast: number
  /** Last month up to the same day of the month, for "by now". */
  lastByNow: number
  /** The biggest figure on the page, for scaling the bars. */
  scale: number
}

/**
 * Spending by category: this month so far against all of last month.
 * Spending is money out, less refunds in the same category; transfers and
 * income aren't spending. A category that nets to nothing is left off.
 */
export function monthView(txns: FinTransaction[], now: Date): MonthView {
  const thisStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime()
  const lastStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime()
  const sameDayLast = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate(), now.getHours(), now.getMinutes()).getTime()
  const nowMap = new Map<string, number>()
  const lastMap = new Map<string, number>()
  let lastByNow = 0
  for (const t of txns) {
    const cat = categoryOf(t)
    if (NOT_SPENDING.has(cat)) continue
    const at = new Date(t.posted_at).getTime()
    const spent = -t.amount_cents
    if (at >= thisStart && at <= now.getTime()) nowMap.set(cat, (nowMap.get(cat) ?? 0) + spent)
    else if (at >= lastStart && at < thisStart) {
      lastMap.set(cat, (lastMap.get(cat) ?? 0) + spent)
      if (at <= sameDayLast) lastByNow += spent
    }
  }
  const cats = new Set([...nowMap.keys(), ...lastMap.keys()])
  const rows = [...cats]
    .map((category) => ({ category, now: Math.max(0, nowMap.get(category) ?? 0), last: Math.max(0, lastMap.get(category) ?? 0) }))
    .filter((r) => r.now > 0 || r.last > 0)
    .sort((a, b) => b.now - a.now || b.last - a.last || a.category.localeCompare(b.category))
  const totalNow = rows.reduce((s, r) => s + r.now, 0)
  const totalLast = rows.reduce((s, r) => s + r.last, 0)
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.now, r.last)))
  return {
    month: monthName(now),
    lastMonth: monthName(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
    rows,
    totalNow,
    totalLast,
    lastByNow: Math.max(0, lastByNow),
    scale,
  }
}

/** A bar's width, 0–100, never so thin it disappears when there is something to show. */
export function barPercent(value: number, scale: number): number {
  if (value <= 0 || scale <= 0) return 0
  return Math.max(2, Math.min(100, Math.round((value / scale) * 1000) / 10))
}

// --- alerts --------------------------------------------------------------------

/** Ids of the alerts this member has seen. */
export function seenBy(seen: FinAlertSeen[], profileId: string | null): Set<string> {
  return new Set(seen.filter((s) => s.profile_id === profileId).map((s) => s.alert_id))
}

export const newestAlerts = (alerts: FinAlert[]): FinAlert[] =>
  [...alerts].sort((a, b) => b.as_of.localeCompare(a.as_of) || b.created_at.localeCompare(a.created_at))

export interface AlertText {
  title: string
  sub: string
  /** Shown as a label over the title. */
  tag: string
}

/** What an alert says, in the vault's words. */
export function alertText(
  alert: FinAlert,
  accounts: FinAccount[],
  txns: FinTransaction[],
  now: Date,
): AlertText {
  const acct = accounts.find((a) => a.id === alert.account_id)
  const txn = alert.transaction_id ? txns.find((t) => t.id === alert.transaction_id) : undefined
  const where = acct ? acct.nickname : 'An account'
  const when = whenLine(alert.as_of, now)
  const amount = alert.amount_cents ?? txn?.amount_cents ?? null
  switch (alert.kind) {
    case 'large': {
      const line = alert.threshold_cents != null ? money(alert.threshold_cents, { whole: true }) : 'your'
      return {
        tag: 'Big charge',
        title: `${amount != null ? money(Math.abs(amount)) : 'A charge'}${txn ? ` at ${txn.merchant}` : ''}`,
        sub: `${where} · ${when} · over your ${line} line`,
      }
    }
    case 'unusual':
      return {
        tag: 'Nano flagged',
        title: txn ? `${money(Math.abs(txn.amount_cents))} at ${txn.merchant}` : amount != null ? money(Math.abs(amount)) : 'Something unusual',
        sub: `${where} · ${when}${alert.note ? ` · ${alert.note}` : ''}`,
      }
    case 'low_balance':
      return {
        tag: 'Low balance',
        title: `${where} is down to ${amount != null ? money(amount) : 'a little'}`,
        sub: `${acct ? accountTag(acct) : ''}${acct ? ' · ' : ''}${when} · under your ${alert.threshold_cents != null ? money(alert.threshold_cents, { whole: true }) : ''} line`,
      }
    case 'overdrawn':
      return {
        tag: 'Overdrawn',
        title: `${where} is overdrawn${amount != null ? `: ${money(amount)}` : ''}`,
        sub: `${acct ? `${accountTag(acct)} · ` : ''}${when}`,
      }
  }
}

// --- the home tile ---------------------------------------------------------------

export interface FinanceTile {
  /** Cash on hand, whole dollars; null when there's nothing yet. */
  total: string | null
  /** The newest alert this member hasn't seen, in a few words. */
  alert: string | null
  unseen: number
}

export function financeTile(
  accounts: FinAccount[],
  alerts: FinAlert[],
  txns: FinTransaction[],
  seen: FinAlertSeen[],
  profileId: string | null,
): FinanceTile {
  const { cash } = vaultTotals(accounts)
  const mine = seenBy(seen, profileId)
  const fresh = newestAlerts(alerts).filter((a) => !mine.has(a.id))
  const top = fresh[0]
  let alert: string | null = null
  if (top) {
    const txn = top.transaction_id ? txns.find((t) => t.id === top.transaction_id) : undefined
    const acct = accounts.find((a) => a.id === top.account_id)
    const amount = top.amount_cents ?? txn?.amount_cents ?? null
    alert =
      top.kind === 'low_balance'
        ? `${acct?.nickname ?? 'An account'} is low`
        : top.kind === 'overdrawn'
          ? `${acct?.nickname ?? 'An account'} is overdrawn`
          : `${amount != null ? money(Math.abs(amount), { whole: Math.abs(amount) >= 100_000 }) : 'A charge'}${txn ? ` at ${txn.merchant}` : ''}`
  }
  return { total: cash == null ? null : money(cash, { whole: true }), alert, unseen: fresh.length }
}
