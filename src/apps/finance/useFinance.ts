import { useMemo } from 'react'
import { useData } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import type { FinAccount, FinAlert, FinAlertSeen, FinSettings, FinTransaction } from '@/data/types'
import { DEFAULT_SETTINGS, newestAlerts, seenBy, sortAccounts } from './model'

/**
 * Finance's rows, from the store, and where they stand.
 *
 * They are never in the phone's saved copy (data/cache.ts), so on a cold
 * start Finance waits for the live load while the rest of the launcher draws
 * from the copy: `status` says which of these the screen is in.
 *
 *   loading   the live load hasn't landed yet
 *   offline   it couldn't be reached, and there is no copy to show instead
 *   missing   the household's database hasn't had 032_finance.sql yet
 *   ready     the rows are in (possibly none)
 */
export type FinStatus = 'loading' | 'offline' | 'missing' | 'ready'

export interface FinanceData {
  status: FinStatus
  me: string | null
  /** Every account, sorted; hidden ones included (screens decide). */
  accounts: FinAccount[]
  txns: FinTransaction[]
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
  const connection = useData((s) => s.connection)
  const missing = useData((s) => s.missingTables.some((t) => t.startsWith('fin_')))
  const rawAccounts = useData((s) => s.fin_accounts)
  const txns = useData((s) => s.fin_transactions)
  const rawAlerts = useData((s) => s.fin_alerts)
  const seen = useData((s) => s.fin_alert_seen)
  const settingsRow = useData((s) => s.fin_settings[0])

  const accounts = useMemo(() => sortAccounts(rawAccounts), [rawAccounts])
  const alerts = useMemo(() => newestAlerts(rawAlerts), [rawAlerts])
  const seenIds = useMemo(() => seenBy(seen, me), [seen, me])
  const settings = settingsRow ?? DEFAULT_SETTINGS

  const status: FinStatus = missing ? 'missing' : ready ? 'ready' : connection === 'offline' ? 'offline' : 'loading'
  return { status, me, accounts, txns, alerts, seen, seenIds, settings }
}
