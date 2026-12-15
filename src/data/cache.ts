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
 * The Calendar's tables (mk_*) and Finance's (fin_*) are in it, so both open
 * at once too, under these rules:
 *   - it lives only in this app's own IndexedDB on this device, and is never
 *     sent anywhere or logged (nothing here prints a row, writes a table or
 *     makes a request);
 *   - it belongs to one member, one sign-in and one household: it is read back
 *     only when all three match the phone's current ones, and a copy that
 *     doesn't match is deleted, not just skipped;
 *   - it is deleted on sign-out, when the phone's member changes, and when
 *     the session is gone at start-up (see launcher/live.ts and useProfile).
 *
 * Finance's rows went in on Avi's decision of Dec 14 ("so it opens
 * instantly"), under exactly these rules and nothing looser.
 *
 * Requests to Nano (nano_asks) hold whatever was asked, from Finance too, so
 * the copy keeps only the owner's own: the database already sends each member
 * only theirs, and this holds even if that ever changed.
 *
 * Med School's tables (ms_*) are never written here: left exactly as they
 * were. Med School waits for the live load, as before.
 */

const KEY = 'launcher:cache:v1'

/** Tables kept out of the saved copy: Med School's. */
const NEVER_SAVED = ['ms_']

export const isCacheable = (table: TableName): boolean => !NEVER_SAVED.some((prefix) => table.startsWith(prefix))

export const CACHED_TABLES: TableName[] = TABLES.filter(isCacheable)

type Rows = Partial<{ [K in TableName]: TableMap[K][] }>

/** Whose copy it is: the member, the sign-in (auth user) and the household (its backend). */
export interface CacheOwner {
  profileId: string
  account: string
  household: string
}

export interface CacheSnapshot extends CacheOwner {
  v: 2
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
  owner: CacheOwner,
  tileLooks: CacheSnapshot['tileLooks'],
  now = Date.now(),
): CacheSnapshot {
  const tables: Rows = {}
  for (const t of CACHED_TABLES) {
    const rows = state[t]
    if (rows) (tables as Record<string, unknown>)[t] = rows
  }
  // Only the owner's own requests to Nano, whatever the store holds.
  if (tables.nano_asks) tables.nano_asks = tables.nano_asks.filter((a) => a.asked_by === owner.profileId)
  const { profileId, account, household } = owner
  return { v: 2, profileId, account, household, savedAt: now, tables, nano: state.nano ?? null, tileLooks }
}

/** A snapshot is usable only by the member, sign-in and household it was saved for, in this format. */
export function usable(snap: unknown, owner: CacheOwner | null): snap is CacheSnapshot {
  const s = snap as CacheSnapshot | null
  return (
    !!s &&
    !!owner &&
    s.v === 2 &&
    !!owner.profileId &&
    !!owner.account &&
    !!owner.household &&
    s.profileId === owner.profileId &&
    s.account === owner.account &&
    s.household === owner.household &&
    typeof s.tables === 'object' &&
    s.tables !== null
  )
}

/**
 * The saved copy, if it is this owner's. Anyone else's — another member,
 * another sign-in, another household, an older format — is deleted on the
 * spot, so it can never be shown later either.
 */
export async function readCache(owner: CacheOwner | null): Promise<CacheSnapshot | null> {
  try {
    const snap = await get<unknown>(KEY)
    if (snap === undefined || snap === null) return null
    if (usable(snap, owner)) return snap
    await del(KEY)
    return null
  } catch {
    return null
  }
}

/** The phone's member changed: a copy saved for anyone else goes. */
export async function forgetUnlessFor(profileId: string | null): Promise<void> {
  try {
    const snap = await get<CacheSnapshot>(KEY)
    if (snap && (!profileId || snap.profileId !== profileId)) await del(KEY)
  } catch {
    /* nothing to forget */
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
    listOlder: (table, before, limit) => via((a) => (a.listOlder ? a.listOlder(table, before, limit) : Promise.resolve([]))),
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
