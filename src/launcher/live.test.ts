import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
  A made-up backend, an in-memory IndexedDB and an in-memory localStorage:
  enough to drive the start-up and sign-in paths that decide whether the
  saved copy (Calendar rows included) may be shown, and when it is wiped.
*/
const SAMPLE_URL = 'https://sampleproj.supabase.co'
vi.mock('@/lib/env', async (importOriginal) => ({ ...(await importOriginal<object>()), SUPABASE_URL: 'https://sampleproj.supabase.co' }))

const idb = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (k: string) => idb.get(k),
  set: async (k: string, v: unknown) => void idb.set(k, structuredClone(v)),
  del: async (k: string) => void idb.delete(k),
}))

const local = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => local.get(k) ?? null,
  setItem: (k: string, v: string) => void local.set(k, String(v)),
  removeItem: (k: string) => void local.delete(k),
})

const { cacheOwner, householdOf, savedCopyAtBoot, storedAccount, storedSessionKey } = await import('./live')
const { snapshotOf, writeCache } = await import('@/data/cache')
const { useProfile } = await import('@/store/useProfile')

const KEY = 'launcher:cache:v1'
const signIn = (userId: string) => local.set(storedSessionKey(SAMPLE_URL), JSON.stringify({ access_token: 'x', user: { id: userId } }))
// A copy with the Calendar's rows and Finance's (and a Finance question to Nano): every path below wipes all of it.
const saveFor = (profileId: string, account: string) =>
  writeCache(
    snapshotOf(
      {
        mk_events: [{ id: 'e1' }] as never,
        fin_accounts: [{ id: 'a1', balance_cents: 312088 }] as never,
        fin_transactions: [{ id: 't1', amount_cents: -4210 }] as never,
        nano_asks: [{ id: 'q1', asked_by: profileId, app_id: 'finance', body: 'was this the laptop?' }] as never,
      },
      { profileId, account, household: householdOf(SAMPLE_URL) },
      {},
    ),
  )
/** Nothing of Finance's anywhere in the phone's storage. */
const noFinanceLeft = () => !JSON.stringify([...idb.values()]).includes('fin_') && !JSON.stringify([...idb.values()]).includes('laptop')

beforeEach(() => {
  idb.clear()
  local.clear()
})

describe('storedSessionKey', () => {
  it('is supabase-js’s default storage key for the project', () => {
    expect(storedSessionKey('https://abcdefgh.supabase.co')).toBe('sb-abcdefgh-auth-token')
  })
})

describe('whose copy may be shown', () => {
  it('reads the signed-in account from the saved session', () => {
    expect(storedAccount()).toBeNull()
    signIn('acct-1')
    expect(storedAccount()).toBe('acct-1')
    local.set(storedSessionKey(SAMPLE_URL), 'not json')
    expect(storedAccount()).toBeNull()
  })

  it('names the household by its backend', () => {
    expect(householdOf('https://one.example/rest')).toBe('https://one.example')
    expect(householdOf('https://two.example')).not.toBe(householdOf('https://one.example'))
    expect(householdOf('not a url')).toBe('')
  })

  it('has no owner without a member or a sign-in', () => {
    expect(cacheOwner('p1')).toBeNull()
    signIn('acct-1')
    expect(cacheOwner(null)).toBeNull()
    expect(cacheOwner('p1')).toEqual({ profileId: 'p1', account: 'acct-1', household: SAMPLE_URL })
  })
})

describe('start-up', () => {
  it('draws the copy for the member and sign-in it was saved for, Finance included', async () => {
    signIn('acct-1')
    await saveFor('p1', 'acct-1')
    const snap = await savedCopyAtBoot('p1')
    expect(snap?.tables.mk_events).toEqual([{ id: 'e1' }])
    expect(snap?.tables.fin_accounts).toEqual([{ id: 'a1', balance_cents: 312088 }])
    expect(snap?.tables.nano_asks).toHaveLength(1)
  })

  it('wipes the copy when the phone has no session (signed out by any route)', async () => {
    await saveFor('p1', 'acct-1')
    expect(await savedCopyAtBoot('p1')).toBeNull()
    expect(idb.has(KEY)).toBe(false)
    expect(noFinanceLeft()).toBe(true)
  })

  it('never loads another member’s copy for a different signed-in profile — and wipes it', async () => {
    signIn('acct-2')
    await saveFor('p1', 'acct-1')
    expect(await savedCopyAtBoot('p2')).toBeNull()
    expect(idb.has(KEY)).toBe(false)
    expect(noFinanceLeft()).toBe(true)
  })

  it('wipes the copy when a different account signed in under the same member id', async () => {
    signIn('acct-2')
    await saveFor('p1', 'acct-1')
    expect(await savedCopyAtBoot('p1')).toBeNull()
    expect(idb.has(KEY)).toBe(false)
    expect(noFinanceLeft()).toBe(true)
  })

  it('wipes the copy when the household changed (another backend), Finance and all', async () => {
    signIn('acct-1')
    await writeCache(
      snapshotOf(
        { fin_accounts: [{ id: 'a1', balance_cents: 312088 }] as never },
        { profileId: 'p1', account: 'acct-1', household: 'https://another-household.example' },
        {},
      ),
    )
    expect(await savedCopyAtBoot('p1')).toBeNull()
    expect(idb.has(KEY)).toBe(false)
    expect(noFinanceLeft()).toBe(true)
  })
})

describe('the phone’s member changes', () => {
  it('keeps the copy when the same member is confirmed', async () => {
    await saveFor('p1', 'acct-1')
    await useProfile.getState().selectProfile('p1')
    expect(idb.has(KEY)).toBe(true)
  })

  it('wipes the copy when another member is selected', async () => {
    await saveFor('p1', 'acct-1')
    await useProfile.getState().selectProfile('p2')
    expect(idb.has(KEY)).toBe(false)
    expect(noFinanceLeft()).toBe(true)
  })

  it('wipes the copy on sign-out (the member is cleared)', async () => {
    await saveFor('p1', 'acct-1')
    await useProfile.getState().clearProfile()
    expect(idb.has(KEY)).toBe(false)
    expect(useProfile.getState().profileId).toBeNull()
    expect(noFinanceLeft()).toBe(true)
  })
})
