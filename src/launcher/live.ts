import type { DataAdapter } from '@/data/adapter'
import { clearCache, readCache, snapshotOf, writeCache, type CacheOwner, type CacheSnapshot } from '@/data/cache'
import { drain } from '@/data/outbox'
import { SUPABASE_URL } from '@/lib/env'
import { useData } from '@/store/useData'
import { tileLook } from '@/store/useMember'
import { useProfile } from '@/store/useProfile'

/**
 * Everything boot needs from the household's backend, loaded on demand.
 *
 * The Supabase client is the largest single library in the app. The home
 * screen can draw from this phone's saved copy without it, so it is fetched
 * alongside that first paint instead of in front of it.
 */

let adapter: Promise<DataAdapter> | null = null

/** The live adapter, created once. A failed attempt is forgotten so the next one retries. */
export function liveAdapter(): Promise<DataAdapter> {
  if (!adapter) {
    const p = Promise.all([import('@/lib/supabase'), import('@/data/supabaseAdapter')]).then(([s, a]) => {
      const sb = s.supabase()
      if (!sb) throw new Error('No backend configured')
      return a.createSupabaseAdapter(sb)
    })
    adapter = p
    p.catch(() => {
      if (adapter === p) adapter = null
    })
  }
  return adapter
}

/** Swap the store onto Supabase and replay anything queued offline. */
export async function goLive(): Promise<void> {
  const a = await liveAdapter()
  await drain(a).catch(() => 0)
  await useData.getState().setAdapter(a)
}

export const hasSession = (): Promise<boolean> => import('@/lib/supabase').then((m) => m.hasSession())
export const whoAmI = () => import('@/lib/household').then((m) => m.whoAmI())
export const ensurePushRegistered = (profileId: string) =>
  import('@/lib/notifications').then((m) => m.ensurePushRegistered(profileId))

/** Where supabase-js keeps the session on this device (its default storage key). */
export function storedSessionKey(url: string = SUPABASE_URL): string {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
}

/**
 * Whether a session was saved on this device, without loading the client.
 * Only ever used to decide whether the saved copy may be shown; the session
 * itself is verified right after, behind it (see App's boot).
 */
export function hasStoredSession(): boolean {
  try {
    return localStorage.getItem(storedSessionKey()) !== null
  } catch {
    return false
  }
}

/**
 * The signed-in account (the auth user's id) from the saved session, without
 * loading the client. Null when there is none or it can't be read — and then
 * nothing is saved or shown from the copy.
 */
export function storedAccount(): string | null {
  try {
    const raw = localStorage.getItem(storedSessionKey())
    if (!raw) return null
    const id = (JSON.parse(raw) as { user?: { id?: unknown } } | null)?.user?.id
    return typeof id === 'string' && id ? id : null
  } catch {
    return null
  }
}

/** Which household this build talks to: its backend. */
export function householdOf(url: string = SUPABASE_URL): string {
  try {
    return new URL(url).origin
  } catch {
    return ''
  }
}

/** Who the saved copy may belong to right now: this member, this sign-in, this household. */
export function cacheOwner(profileId: string | null): CacheOwner | null {
  const account = storedAccount()
  const household = householdOf()
  if (!profileId || !account || !household) return null
  return { profileId, account, household }
}

/**
 * The saved copy to draw at start-up, if there is one for whoever is signed in.
 * No session on the device (signed out, by any route) means nothing saved may
 * outlive it: the copy is deleted.
 */
export async function savedCopyAtBoot(profileId: string | null): Promise<CacheSnapshot | null> {
  if (!hasStoredSession()) {
    await clearCache()
    return null
  }
  return readCache(cacheOwner(profileId))
}

/**
 * Keep the saved copy current: a second after the store settles, and when the
 * app goes to the background. Live data only — never the local fallback.
 */
let writer: (() => void) | null = null
export function startCacheWriter(): void {
  if (writer) return
  let timer: ReturnType<typeof setTimeout> | null = null
  const save = () => {
    timer = null
    const state = useData.getState()
    const profileId = useProfile.getState().profileId
    if (!profileId || !state.ready || state.connection !== 'live') return
    const owner = cacheOwner(profileId)
    if (!owner) return
    void writeCache(snapshotOf(state, owner, tileLook(profileId, state.mk_settings, state.mk_partner)))
  }
  const schedule = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(save, 1200)
  }
  const unsubscribe = useData.subscribe(schedule)
  const onHide = () => {
    if (document.visibilityState === 'hidden' && timer) {
      clearTimeout(timer)
      save()
    }
  }
  document.addEventListener('visibilitychange', onHide)
  schedule()
  writer = () => {
    unsubscribe()
    document.removeEventListener('visibilitychange', onHide)
    if (timer) clearTimeout(timer)
  }
}
