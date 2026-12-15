import { useMemo } from 'react'
import { useData } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import type { FinAccount, FinAlert, FinAlertSeen, FinSettings, FinTransaction } from '@/data/types'
import { DEFAULT_SETTINGS, newestAlerts, seenBy, sortAccounts } from './model'
import { ledgerCapped, useFinOlder, withOlder } from './older'

/**
 * Finance's rows, from the store, and where they stand.
 *
 * They are in the phone's saved copy (data/cache.ts, under the Calendar's
 * rules), so on a cold start Finance draws from the copy at once and the
 * live rows replace it behind. `status` says which of these the screen is in:
 *
 *   loading   no rows yet: the live load hasn't landed and the copy had
 *             none (a first start, or a copy saved before Finance existed)
 *   offline   it couldn't be reached, and there is no copy to show instead
 *   missing   the household's database hasn't had 032_finance.sql yet
 *   ready     the rows are in (possibly none), live or from the copy
 */
export type FinStatus = 'loading' | 'offline' | 'missing' | 'ready'

export interface FinanceData {
  status: FinStatus
  me: string | null
  /** Every account, sorted; hidden ones included (screens decide). */
  accounts: FinAccount[]
  /** The loaded transactions and any older pages fetched since ("Load older"). */
  txns: FinTransaction[]
  /** The first load stopped at its cap, so older ones may be waiting. */
  capped: boolean
  /** Newest first. */
  alerts: FinAlert[]
  seen: FinAlertSeen[]
  /** Ids of the alerts this member has seen. */
  seenIds: Set<string>
  settings: Pick<FinSettings, 'alert_over_cents' | 'low_balance_cents'>
}

export function useFinance(): FinanceData {
  const me = useProfile((s) => s.profileId)
  const ready = useData((s) => s.ready)
  // Drawn from this phone's saved copy until the live rows land.
  const fromCopy = useData((s) => s.cachedAt !== null)
  const connection = useData((s) => s.connection)
  const missing = useData((s) => s.missingTables.some((t) => t.startsWith('fin_')))
  const rawAccounts = useData((s) => s.fin_accounts)
  const loadedTxns = useData((s) => s.fin_transactions)
  const olderRows = useFinOlder((s) => s.rows)
  const txns = useMemo(() => withOlder(loadedTxns, olderRows), [loadedTxns, olderRows])
  const rawAlerts = useData((s) => s.fin_alerts)
  const seen = useData((s) => s.fin_alert_seen)
  const settingsRow = useData((s) => s.fin_settings[0])

  const accounts = useMemo(() => sortAccounts(rawAccounts), [rawAccounts])
  const alerts = useMemo(() => newestAlerts(rawAlerts), [rawAlerts])
  const seenIds = useMemo(() => seenBy(seen, me), [seen, me])
  const settings = settingsRow ?? DEFAULT_SETTINGS

  const status: FinStatus = missing
    ? 'missing'
    : ready || (fromCopy && rawAccounts.length > 0)
      ? 'ready'
      : connection === 'offline'
        ? 'offline'
        : 'loading'
  return { status, me, accounts, txns, capped: ledgerCapped(loadedTxns.length), alerts, seen, seenIds, settings }
}
