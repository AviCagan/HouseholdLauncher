import { describe, expect, it } from 'vitest'
import { useData } from './useData'
import { snapshotOf } from '@/data/cache'
import type { DataAdapter } from '@/data/adapter'

/**
 * Cached-first start: the saved copy is drawn at once, and the live load
 * replaces it. `ready` keeps meaning "live data is in": Med School waits on
 * it (it isn't in the copy), and the Calendar publishes only once it is.
 */
const OWNER = { profileId: 'p1', account: 'acct-1', household: 'https://sample.example' }
describe('hydrate from the saved copy', () => {
  const todo = { id: 't1', title: 'Saved to-do' }
  const people = [{ id: 'p1', display_name: 'Pat' }, { id: 'n1', display_name: 'Assistant', role: 'agent' }]

  it('puts the saved rows on screen without claiming to be live', () => {
    useData.setState({ ready: false, todos: [], cachedAt: null })
    useData.getState().hydrate(snapshotOf({ todos: [todo] as never, profiles: people as never, mk_events: [{ id: 'e1' }] as never }, OWNER, { mikvah: { name: 'Dates' } }, 42))
    const s = useData.getState()
    expect(s.todos).toEqual([todo])
    expect(s.mk_events).toEqual([{ id: 'e1' }])
    expect(s.ready).toBe(false)
    expect(s.cachedAt).toBe(42)
    expect(s.cachedTileLooks).toEqual({ mikvah: { name: 'Dates' } })
  })

  it('keeps the assistant out of the people list, as the live load does', () => {
    const s = useData.getState()
    expect(s.profiles.map((p) => p.id)).toEqual(['p1'])
    expect(s.nano?.id).toBe('n1')
  })

  it('is replaced by the live load, which clears the saved-copy marker', async () => {
    const live: DataAdapter = {
      kind: 'supabase',
      list: async (table) => (table === 'todos' ? [{ id: 't2', title: 'Live' }] : []) as never,
      insert: async (_t, row) => row as never,
      update: async () => null as never,
      remove: async () => {},
      claim: async () => ({ won: true }) as never,
      unclaim: async () => null as never,
      steal: async () => ({ won: true }) as never,
      completeRecurring: async () => ({ won: true }) as never,
      subscribe: () => () => {},
    }
    await useData.getState().setAdapter(live)
    const s = useData.getState()
    expect(s.todos.map((t) => t.id)).toEqual(['t2'])
    expect(s.cachedAt).toBeNull()
    expect(s.ready).toBe(true)
    expect(s.connection).toBe('live')
  })
})
