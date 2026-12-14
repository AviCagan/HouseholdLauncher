import { describe, expect, it, vi } from 'vitest'
import type { DataAdapter } from './adapter'
import { CACHED_TABLES, deferredAdapter, isCacheable, snapshotOf, usable } from './cache'

describe('what the saved copy holds', () => {
  it('never includes the Calendar or Med School tables', () => {
    expect(isCacheable('mk_events')).toBe(false)
    expect(isCacheable('mk_settings')).toBe(false)
    expect(isCacheable('ms_tasks')).toBe(false)
    expect(CACHED_TABLES.some((t) => t.startsWith('mk_') || t.startsWith('ms_'))).toBe(false)
  })

  it('keeps the everyday tables', () => {
    for (const t of ['todos', 'shopping_items', 'debts', 'meals', 'profiles', 'app_access'] as const) {
      expect(isCacheable(t)).toBe(true)
    }
  })

  it('copies only cacheable tables out of the store state', () => {
    const snap = snapshotOf(
      { todos: [{ id: 't1' }] as never, mk_events: [{ id: 'secret' }] as never, ms_tasks: [{ id: 'm' }] as never },
      'p1',
      { mikvah: { name: 'Dates' } },
      1000,
    )
    expect(snap.tables.todos).toHaveLength(1)
    expect('mk_events' in snap.tables).toBe(false)
    expect('ms_tasks' in snap.tables).toBe(false)
    expect(snap).toMatchObject({ v: 1, profileId: 'p1', savedAt: 1000, tileLooks: { mikvah: { name: 'Dates' } } })
  })
})

describe('whose copy it is', () => {
  const snap = snapshotOf({ todos: [] }, 'p1', {})
  it('is usable only by the member it was saved for', () => {
    expect(usable(snap, 'p1')).toBe(true)
    expect(usable(snap, 'p2')).toBe(false)
    expect(usable(snap, null)).toBe(false)
  })
  it('rejects anything not in this format', () => {
    expect(usable({ ...snap, v: 2 }, 'p1')).toBe(false)
    expect(usable(null, 'p1')).toBe(false)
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
