import type { Debt, DebtDirection } from '@/data/types'
import { daysUntil } from '@/lib/deadline'
import { normaliseName, summarise, type PersonTotal } from './summary'

/**
 * Owe & Owed as a ledger (approved Dec 14 design): the two totals at the
 * top, then a line per person on each side, and what was settled today
 * stamped PAID where it stood. Pure, with `now` injected.
 */

export interface LedgerLine {
  person: PersonTotal
  /** The open entries behind the line, newest first. */
  entries: Debt[]
  /** "Concert tickets · 2 weeks ago", "Pizza night · Pat lent", "3 entries · newest yesterday". */
  note: string
}

export interface PaidLine {
  debt: Debt
  note: string
}

export interface LedgerSide {
  direction: DebtDirection
  total: number
  people: number
  lines: LedgerLine[]
  paidToday: PaidLine[]
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "4 months ago". */
export function ago(iso: string, now: Date): string {
  const days = -daysUntil(iso, now)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 14) return `${days} days ago`
  if (days < 60) return `${Math.round(days / 7)} weeks ago`
  if (days < 365) return `${Math.round(days / 30)} months ago`
  const years = Math.round(days / 365)
  return years === 1 ? 'a year ago' : `${years} years ago`
}

/**
 * Who covered it, when it wasn't you: "Pat lent" on money owed to us, "Pat
 * borrowed" on money we owe. Null when it was you, or unknown.
 */
function byWhom(debt: Debt, me: string | null, nameOf: (id: string) => string | null): string | null {
  if (!debt.created_by || debt.created_by === me) return null
  const name = nameOf(debt.created_by)
  if (!name) return null
  return debt.direction === 'owed_to_us' ? `${name} lent` : `${name} borrowed`
}

function lineNote(entries: Debt[], me: string | null, nameOf: (id: string) => string | null, now: Date): string {
  if (entries.length > 1) return `${entries.length} entries · newest ${ago(entries[0].created_at, now)}`
  const d = entries[0]
  const tail = byWhom(d, me, nameOf) ?? ago(d.created_at, now)
  return d.reason ? `${d.reason} · ${tail}` : tail[0].toUpperCase() + tail.slice(1)
}

export function ledgerSide(
  debts: Debt[],
  direction: DebtDirection,
  me: string | null,
  nameOf: (id: string) => string | null,
  now: Date,
): LedgerSide {
  const people = summarise(debts, direction)
  const open = debts.filter((d) => d.direction === direction && !d.is_paid)
  const lines = people.map((person) => {
    const entries = open
      .filter((d) => normaliseName(d.counterparty) === person.key)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
    return { person, entries, note: lineNote(entries, me, nameOf, now) }
  })
  const paidToday = debts
    .filter((d) => d.direction === direction && d.is_paid && d.paid_at && daysUntil(d.paid_at, now) === 0)
    .sort((a, b) => (b.paid_at ?? '').localeCompare(a.paid_at ?? ''))
    .map((debt) => ({ debt, note: `${debt.reason ? `${debt.reason} · ` : ''}paid today` }))
  return {
    direction,
    total: people.reduce((n, p) => n + p.total, 0),
    people: people.length,
    lines,
    paidToday,
  }
}

/** Settled before today: the collapsed history at the bottom. */
export const paidEarlier = (debts: Debt[], now: Date): Debt[] =>
  debts
    .filter((d) => d.is_paid && !(d.paid_at && daysUntil(d.paid_at, now) === 0))
    .sort((a, b) => (b.paid_at ?? '').localeCompare(a.paid_at ?? ''))

/** "$60.50" — always two places, as a ledger column is. */
export const ledgerMoney = (cents: number): string =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** The add bar's "Who?" field: "Sam for pizza" carries the reason too. */
export function splitWho(text: string): { name: string; reason: string | null } {
  const t = text.trim().replace(/\s+/g, ' ')
  const m = t.match(/^(.+?)\s+(?:for|—|-)\s+(.+)$/i)
  if (!m) return { name: t, reason: null }
  return { name: m[1].trim(), reason: m[2].trim() }
}
