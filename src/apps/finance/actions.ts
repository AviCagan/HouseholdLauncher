import { toast } from 'sonner'
import { useData } from '@/store/useData'
import { newId, nowIso, rowKey, type TableMap } from '@/data/adapter'
import { fire } from '@/lib/haptics'
import type { FinAlertSeen } from '@/data/types'
import { isCategory } from './model'
import { shortLineProblem } from './digits'
import { logFailure } from './log'
import { useFinOlder } from './older'

/**
 * Finance's writes. There are only four kinds, because the app shows money
 * and never moves any: a category, an account's nickname or hidden switch,
 * an alert marked seen (or not), and the alert lines. Everything else comes
 * from Nano. The database holds members to exactly these columns
 * (fin_guard in 032_finance.sql); these are the same rules, so a refused
 * write is a surprise rather than a habit.
 *
 * Same optimistic shape as every other app: applied under the finger, then
 * sent, and put back exactly as it was if it fails.
 */

type Patchable = 'fin_transactions' | 'fin_accounts' | 'fin_settings'

async function patch<T extends Patchable>(table: T, id: string, change: Partial<TableMap[T]>, fail: string): Promise<boolean> {
  const rows = useData.getState()[table] as TableMap[T][]
  const before = rows.find((r) => rowKey(table, r) === id)
  if (!before) return table === 'fin_transactions' ? patchOlder(id, change as never, fail) : false
  const put = (row: TableMap[T]) =>
    useData.setState({
      [table]: (useData.getState()[table] as TableMap[T][]).map((r) => (rowKey(table, r) === id ? row : r)),
    } as never)
  put({ ...before, ...change, updated_at: nowIso() })
  try {
    await useData.getState().adapter.update(table, id, change)
    return true
  } catch (err) {
    put(before)
    fire('error')
    toast.error(fail)
    logFailure(table, err)
    return false
  }
}

/** A transaction from an older page ("Load older"): the same write, kept in that page. */
async function patchOlder(id: string, change: Partial<TableMap['fin_transactions']>, fail: string): Promise<boolean> {
  const before = useFinOlder.getState().rows.find((r) => r.id === id)
  if (!before) return false
  useFinOlder.getState().replace({ ...before, ...change, updated_at: nowIso() })
  try {
    await useData.getState().adapter.update('fin_transactions', id, change)
    return true
  } catch (err) {
    useFinOlder.getState().replace(before)
    fire('error')
    toast.error(fail)
    logFailure('fin_transactions', err)
    return false
  }
}

export async function setCategory(id: string, category: string | null, profileId: string | null): Promise<boolean> {
  const next = category?.trim() || null
  if (next !== null && !isCategory(next)) {
    fire('warning')
    toast('Letters, spaces and & / - only, up to 30')
    return false
  }
  fire('tap')
  // Clearing it is a choice too: the owner's "none" stays theirs, and Nano leaves it.
  return patch('fin_transactions', id, { category: next, category_by: profileId }, "Couldn't change the category")
}

export async function renameAccount(id: string, nickname: string): Promise<boolean> {
  // The database's own rule (fin_short_line, 30), so a refusal is a clear message here, not a failed save.
  const next = nickname.trim()
  const problem = next ? shortLineProblem(next, 30) : 'Give it a name'
  if (problem) {
    fire('warning')
    toast(problem)
    return false
  }
  fire('tap')
  return patch('fin_accounts', id, { nickname: next }, "Couldn't rename it")
}

export async function setHidden(id: string, hidden: boolean): Promise<boolean> {
  fire(hidden ? 'toggleOff' : 'toggleOn')
  return patch('fin_accounts', id, { hidden }, "Couldn't change that")
}

export async function saveLines(alertOverCents: number, lowBalanceCents: number): Promise<boolean> {
  fire('tap')
  return patch(
    'fin_settings',
    'singleton',
    { alert_over_cents: alertOverCents, low_balance_cents: lowBalanceCents },
    "Couldn't save the alert lines",
  )
}

/** Mark alerts seen by this member. Already-seen ones are skipped. */
export async function markSeen(alertIds: string[], profileId: string | null): Promise<void> {
  if (!profileId || alertIds.length === 0) return
  const have = new Set(useData.getState().fin_alert_seen.filter((s) => s.profile_id === profileId).map((s) => s.alert_id))
  const rows: FinAlertSeen[] = alertIds
    .filter((id) => !have.has(id))
    .map((alert_id) => ({ id: newId(), alert_id, profile_id: profileId, seen_at: nowIso() }))
  if (rows.length === 0) return
  fire('success')
  useData.setState({ fin_alert_seen: [...useData.getState().fin_alert_seen, ...rows] })
  const { adapter } = useData.getState()
  const results = await Promise.allSettled(rows.map((r) => adapter.insert('fin_alert_seen', r)))
  const failed = new Set(rows.filter((_, i) => results[i].status === 'rejected').map((r) => r.id))
  if (failed.size) {
    useData.setState({ fin_alert_seen: useData.getState().fin_alert_seen.filter((s) => !failed.has(s.id)) })
    toast.error("Couldn't mark that seen")
  }
}

export async function markUnseen(alertId: string, profileId: string | null): Promise<void> {
  const row = useData.getState().fin_alert_seen.find((s) => s.alert_id === alertId && s.profile_id === profileId)
  if (!row) return
  fire('toggleOff')
  useData.setState({ fin_alert_seen: useData.getState().fin_alert_seen.filter((s) => s.id !== row.id) })
  try {
    await useData.getState().adapter.remove('fin_alert_seen', row.id)
  } catch (err) {
    useData.setState({ fin_alert_seen: [...useData.getState().fin_alert_seen, row] })
    toast.error("Couldn't change that")
    logFailure('fin_alert_seen', err)
  }
}
