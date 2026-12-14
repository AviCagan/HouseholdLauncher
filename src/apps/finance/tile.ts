import type { FinAccount, FinAlert, FinAlertSeen, FinTransaction } from '@/data/types'

/**
 * What Finance's home tile says, and the few sums it needs: cash on hand and
 * the newest alert this member hasn't seen.
 *
 * Its own small module because the home screen is in the first load: the
 * bundler places a whole module wherever its first importer lives, so the
 * tile importing model.ts would have carried all of the Ledger's and This
 * month's code into the first load with it. model.ts re-exports all of this.
 */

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

// --- the vault's totals -----------------------------------------------------------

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

// --- alerts seen ------------------------------------------------------------------

/** Ids of the alerts this member has seen. */
export function seenBy(seen: FinAlertSeen[], profileId: string | null): Set<string> {
  return new Set(seen.filter((s) => s.profile_id === profileId).map((s) => s.alert_id))
}

export const newestAlerts = (alerts: FinAlert[]): FinAlert[] =>
  [...alerts].sort((a, b) => b.as_of.localeCompare(a.as_of) || b.created_at.localeCompare(a.created_at))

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
