import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DataAdapter } from './adapter'

/*
  IndexedDB stand-in: the copy lives under one key in the app's own store,
  so a Map is the whole of it.
*/
const idb = new Map<string, unknown>()
vi.mock('idb-keyval', () => ({
  get: async (k: string) => idb.get(k),
  set: async (k: string, v: unknown) => void idb.set(k, structuredClone(v)),
  del: async (k: string) => void idb.delete(k),
}))

const { CACHED_TABLES, clearCache, deferredAdapter, forgetUnlessFor, isCacheable, readCache, snapshotOf, usable, writeCache } =
  await import('./cache')

const KEY = 'launcher:cache:v1'
const PAT = { profileId: 'p1', account: 'acct-1', household: 'https://sample-one.example' }

beforeEach(() => idb.clear())

describe('what the saved copy holds', () => {
  it('includes the Calendar tables, and never Med School', () => {
    expect(isCacheable('mk_events')).toBe(true)
    expect(isCacheable('mk_settings')).toBe(true)
    expect(isCacheable('mk_reminders')).toBe(true)
    expect(isCacheable('ms_tasks')).toBe(false)
    expect(CACHED_TABLES.some((t) => t.startsWith('ms_'))).toBe(false)
    expect(CACHED_TABLES).toContain('mk_shared')
  })

  it('holds Finance, under the same rules as the Calendar', () => {
    for (const t of ['fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen', 'fin_settings'] as const) {
      expect(isCacheable(t)).toBe(true)
    }
    const snap = snapshotOf(
      {
        debts: [{ id: 'd1' }] as never,
        fin_accounts: [{ id: 'a1', balance_cents: 100 }] as never,
        fin_transactions: [{ id: 't1', amount_cents: -100 }] as never,
        fin_alerts: [{ id: 'x1' }] as never,
        fin_alert_seen: [{ id: 's1' }] as never,
        fin_settings: [{ singleton: true }] as never,
      },
      PAT,
      {},
      1000,
    )
    expect(Object.keys(snap.tables).sort()).toEqual(['debts', 'fin_accounts', 'fin_alert_seen', 'fin_alerts', 'fin_settings', 'fin_transactions'])
    expect(snap).toMatchObject({ profileId: PAT.profileId, account: PAT.account, household: PAT.household })
  })

  it("keeps only the owner's own requests to Nano, Finance questions included", () => {
    const snap = snapshotOf(
      {
        nano_asks: [
          { id: 'q1', asked_by: 'p1', app_id: 'finance', item_title: null, body: 'was this the laptop?' },
          { id: 'q2', asked_by: 'p2', app_id: 'finance', item_title: null, body: 'someone else asked' },
          { id: 'q3', asked_by: 'p1', app_id: 'things', item_title: null, body: 'add milk' },
        ] as never,
      },
      PAT,
      {},
    )
    expect(snap.tables.nano_asks?.map((a) => a.id)).toEqual(['q1', 'q3'])
  })

  it('keeps the everyday tables', () => {
    for (const t of ['todos', 'shopping_items', 'debts', 'meals', 'profiles', 'app_access'] as const) {
      expect(isCacheable(t)).toBe(true)
    }
  })

  it('copies the Calendar rows with the rest, and leaves Med School out', () => {
    const snap = snapshotOf(
      { todos: [{ id: 't1' }] as never, mk_events: [{ id: 'e1' }] as never, ms_tasks: [{ id: 'm' }] as never },
      PAT,
      { mikvah: { name: 'Dates' } },
      1000,
    )
    expect(snap.tables.todos).toHaveLength(1)
    expect(snap.tables.mk_events).toHaveLength(1)
    expect('ms_tasks' in snap.tables).toBe(false)
    expect(snap).toMatchObject({ v: 2, ...PAT, savedAt: 1000, tileLooks: { mikvah: { name: 'Dates' } } })
  })
})

describe('whose copy it is', () => {
  const snap = snapshotOf({ todos: [] }, PAT, {})
  it('is usable only by the member, sign-in and household it was saved for', () => {
    expect(usable(snap, PAT)).toBe(true)
    expect(usable(snap, { ...PAT, profileId: 'p2' })).toBe(false)
    expect(usable(snap, { ...PAT, account: 'acct-2' })).toBe(false)
    expect(usable(snap, { ...PAT, household: 'https://sample-two.example' })).toBe(false)
    expect(usable(snap, null)).toBe(false)
  })
  it('rejects anything not in this format', () => {
    expect(usable({ ...snap, v: 1 }, PAT)).toBe(false)
    expect(usable({ ...snap, tables: null }, PAT)).toBe(false)
    expect(usable(null, PAT)).toBe(false)
  })
})

describe('wiping the copy', () => {
  // The Calendar's rows and Finance's, wiped by every path alike.
  const save = () =>
    writeCache(
      snapshotOf(
        {
          mk_events: [{ id: 'e1' }] as never,
          fin_accounts: [{ id: 'a1', balance_cents: 312088 }] as never,
          fin_transactions: [{ id: 't1', amount_cents: -4210 }] as never,
          nano_asks: [{ id: 'q1', asked_by: 'p1', app_id: 'finance', body: 'was this the laptop?' }] as never,
        },
        PAT,
        {},
        5,
      ),
    )

  it('reads back its own copy, Calendar and Finance rows and all', async () => {
    await save()
    const back = await readCache(PAT)
    expect(back?.tables.mk_events).toEqual([{ id: 'e1' }])
    expect(back?.tables.fin_accounts).toEqual([{ id: 'a1', balance_cents: 312088 }])
    expect(back?.tables.fin_transactions).toHaveLength(1)
    expect(back?.tables.nano_asks).toHaveLength(1)
  })

  it('deletes the copy when another member asks for it — and never returns it', async () => {
    await save()
    expect(await readCache({ ...PAT, profileId: 'p2' })).toBeNull()
    expect(idb.has(KEY)).toBe(false)
    expect(await readCache(PAT)).toBeNull()
  })

  it('deletes the copy when the sign-in changed under the same member', async () => {
    await save()
    expect(await readCache({ ...PAT, account: 'acct-2' })).toBeNull()
    expect(idb.has(KEY)).toBe(false)
  })

  it('deletes the copy when the household changed', async () => {
    await save()
    expect(await readCache({ ...PAT, household: 'https://sample-two.example' })).toBeNull()
    expect(idb.has(KEY)).toBe(false)
  })

  it('deletes a copy when nobody can be matched to it', async () => {
    await save()
    expect(await readCache(null)).toBeNull()
    expect(idb.has(KEY)).toBe(false)
  })

  it('deletes an older-format copy', async () => {
    idb.set(KEY, { v: 1, profileId: 'p1', savedAt: 1, tables: {} })
    expect(await readCache(PAT)).toBeNull()
    expect(idb.has(KEY)).toBe(false)
  })

  it('forgets the copy when the phone switches to another member, keeps it for the same one', async () => {
    await save()
    await forgetUnlessFor('p1')
    expect(idb.has(KEY)).toBe(true)
    await forgetUnlessFor('p2')
    expect(idb.has(KEY)).toBe(false)
  })

  it('forgets the copy when the member is cleared', async () => {
    await save()
    await forgetUnlessFor(null)
    expect(idb.has(KEY)).toBe(false)
  })

  it('clearCache deletes it outright', async () => {
    await save()
    await clearCache()
    expect(idb.has(KEY)).toBe(false)
  })

  it('never logs anything while reading, writing or wiping', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}))
    await save()
    await readCache(PAT)
    await readCache({ ...PAT, profileId: 'p2' })
    await save()
    await forgetUnlessFor('p2')
    await clearCache()
    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    }
  })
})

describe('deferredAdapter — writes made before the live adapter exists', () => {
  it('waits for the real adapter and then goes through it', async () => {
    let resolve!: (a: DataAdapter) => void
    const real = new Promise<DataAdapter>((r) => (resolve = r))
    const update = vi.fn(async () => ({ id: 'x' }))
    const deferred = deferredAdapter(real)
    const pending = deferred.update('todos', 'x', { title: 'New' } as never)
    expect(update).not.toHaveBeenCalled()
    resolve({ update } as unknown as DataAdapter)
    await expect(pending).resolves.toEqual({ id: 'x' })
    expect(update).toHaveBeenCalledWith('todos', 'x', { title: 'New' })
  })

  it('subscribes once the real adapter arrives, and unsubscribes cleanly', async () => {
    const stop = vi.fn()
    const subscribe = vi.fn(() => stop)
    const real = Promise.resolve({ subscribe } as unknown as DataAdapter)
    const off = deferredAdapter(real).subscribe(() => {}, () => {})
    await real
    await Promise.resolve()
    expect(subscribe).toHaveBeenCalledTimes(1)
    off()
    expect(stop).toHaveBeenCalledTimes(1)
  })
})
