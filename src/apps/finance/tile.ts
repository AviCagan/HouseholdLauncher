import type { FinAlert, FinAlertKind, FinAlertSeen } from '@/data/types'

/**
 * What Finance's home tile says: a lock, and the kind of the newest alert
 * this member hasn't seen. No amounts and no names: the tile is on the home
 * screen, where anyone glancing at the phone can read it. The money stays
 * inside the app.
 *
 * Its own small module because the home screen is in the first load: the
 * bundler places a whole module wherever its first importer lives, so the
 * tile importing model.ts would carry the whole app's model into the first
 * load with it. model.ts re-exports all of this.
 */

/** Each alert kind in a few words, as the tile and the Alerts tab label it. */
export const ALERT_KIND: Record<FinAlertKind, string> = {
  large: 'Big charge',
  unusual: 'Nano flagged',
  low_balance: 'Low balance',
  overdrawn: 'Overdrawn',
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
  /** The kind of the newest alert this member hasn't seen ("Big charge"); null when none. */
  alert: string | null
  unseen: number
}

export function financeTile(alerts: FinAlert[], seen: FinAlertSeen[], profileId: string | null): FinanceTile {
  const mine = seenBy(seen, profileId)
  const fresh = newestAlerts(alerts).filter((a) => !mine.has(a.id))
  return { alert: fresh[0] ? ALERT_KIND[fresh[0].kind] : null, unseen: fresh.length }
}
