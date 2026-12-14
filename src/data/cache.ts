import { del, get, set } from 'idb-keyval'
import type { DataAdapter, TableMap, TableName } from './adapter'
import { TABLES } from './adapter'

/**
 * The last data this phone saw, so the next cold start can show it at once.
 *
 * Without it every launch waited on the network for every table before the
 * home screen could draw — a blank screen for as long as the slowest request
 * took. Now boot draws from this copy straight away and the live load runs
 * behind it, replacing the copy as soon as it lands (and realtime keeps it
 * current from there, exactly as before).
 *
 * What is never written here:
 *   - the Calendar's tables (mk_*): private to one person, and the calendar
 *     opens on its live rows only;
 *   - Med School's tables (ms_*): left exactly as they were this round.
 * Both apps wait for the live load (they already check `ready`), so they
 * never draw from a copy that doesn't include them.
 *
 * The copy belongs to one member on one device: it is read back only for the
 * same profile id, and sign-out deletes it.
 */

const KEY = 'launcher:cache:v1'

export const isCacheable = (table: TableName): boolean => !table.startsWith('mk_') && !table.startsWith('ms_')

export const CACHED_TABLES: TableName[] = TABLES.filter(isCacheable)

type Rows = Partial<{ [K in TableName]: TableMap[K][] }>

export interface CacheSnapshot {
  v: 1
  profileId: string
  savedAt: number
  tables: Rows
  /** Nano's own profile row, kept out of `profiles` the same way the store keeps it. */
  nano: unknown
  /** Renamed tiles (the Calendar's), so the home screen doesn't flicker to the default name. */
  tileLooks: Record<string, { name?: string; icon?: string }>
}

/** What to save, from the store's state. Pure. */
export function snapshotOf(
  state: Rows & { nano?: unknown },
  profileId: string,
  tileLooks: CacheSnapshot['tileLooks'],
  now = Date.now(),
): CacheSnapshot {
  const tables: Rows = {}
  for (const t of CACHED_TABLES) {
    const rows = state[t]
    if (rows) (tables as Record<string, unknown>)[t] = rows
  }
  return { v: 1, profileId, savedAt: now, tables, nano: state.nano ?? null, tileLooks }
}

/** A snapshot is usable only by the member it was saved for, in this format. */
export function usable(snap: unknown, profileId: string | null): snap is CacheSnapshot {
  const s = snap as CacheSnapshot | null
  return !!s && s.v === 1 && !!profileId && s.profileId === profileId && typeof s.tables === 'object'
}

export async function readCache(profileId: string | null): Promise<CacheSnapshot | null> {
  if (!profileId) return null
  try {
    const snap = await get<CacheSnapshot>(KEY)
    return usable(snap, profileId) ? snap : null
  } catch {
    return null
  }
}

export async function writeCache(snap: CacheSnapshot): Promise<void> {
  try {
    await set(KEY, snap)
  } catch {
    /* storage full or unavailable: next start is simply a cold one */
  }
}

export async function clearCache(): Promise<void> {
  try {
    await del(KEY)
  } catch {
    /* nothing to clear */
  }
}

/**
 * An adapter that waits for the real one.
 *
 * Boot shows the cached copy before the live adapter exists. A tick or an
 * edit in that window must still reach the household's database, not the
 * on-device fallback that the store starts with — so every call here waits
 * for the real adapter and then goes through it.
 */
export function deferredAdapter(real: Promise<DataAdapter>): DataAdapter {
  const via = <R>(fn: (a: DataAdapter) => Promise<R>) => real.then(fn)
  return {
    kind: 'supabase',
    list: (table) => via((a) => a.list(table)),
    insert: (table, row) => via((a) => a.insert(table, row)),
    update: (table, id, patch) => via((a) => a.update(table, id, patch)),
    remove: (table, id) => via((a) => a.remove(table, id)),
    claim: (table, id, profileId) => via((a) => a.claim(table, id, profileId)),
    unclaim: (table, id, profileId) => via((a) => a.unclaim(table, id, profileId)),
    steal: (table, id, profileId, seen) => via((a) => a.steal(table, id, profileId, seen)),
    completeRecurring: (id, profileId, seen) => via((a) => a.completeRecurring(id, profileId, seen)),
    subscribe: (onChange, onResync) => {
      let stop: (() => void) | null = null
      let stopped = false
      void real.then((a) => {
        if (!stopped) stop = a.subscribe(onChange, onResync)
      })
      return () => {
        stopped = true
        stop?.()
      }
    },
  }
}
