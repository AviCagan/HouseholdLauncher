import { create } from 'zustand'
import { LIST_CAPS } from '@/data/adapter'
import { useData } from '@/store/useData'
import type { FinTransaction } from '@/data/types'
import { logFailure } from './log'

/**
 * The Ledger's older pages: transactions past the newest 1,000 the app loads
 * with everything else (LIST_CAPS), fetched on "Load older".
 *
 * Kept here rather than in the store's fin_transactions so a reconnect, which
 * reloads the newest 1,000 from scratch, doesn't take them away while you're
 * reading. They are in memory only: not in the saved copy, gone on restart.
 */
export const OLDER_PAGE = 500

interface Older {
  rows: FinTransaction[]
  loading: boolean
  /** No more to load: the last page came back short, or added nothing new. */
  done: boolean
  failed: boolean
  loadMore: (loaded: FinTransaction[]) => Promise<void>
  /** Put one row back after an edit (the category picker). */
  replace: (row: FinTransaction) => void
}

export const useFinOlder = create<Older>((set, get) => ({
  rows: [],
  loading: false,
  done: false,
  failed: false,

  async loadMore(loaded) {
    const { adapter } = useData.getState()
    if (get().loading || get().done || !adapter.listOlder || loaded.length === 0) return
    const oldest = loaded.reduce((min, t) => (t.posted_at < min ? t.posted_at : min), loaded[0].posted_at)
    set({ loading: true, failed: false })
    try {
      const page = (await adapter.listOlder('fin_transactions', oldest, OLDER_PAGE)) as FinTransaction[]
      const have = new Set(loaded.map((t) => t.id))
      const fresh = page.filter((t) => !have.has(t.id))
      set((s) => ({ rows: [...s.rows, ...fresh], loading: false, done: page.length < OLDER_PAGE || fresh.length === 0 }))
    } catch (err) {
      logFailure('fin_transactions', err)
      set({ loading: false, failed: true })
    }
  },

  replace(row) {
    set((s) => ({ rows: s.rows.map((r) => (r.id === row.id ? row : r)) }))
  },
}))

/** The first load reached its cap, so there may be older ones to page through. */
export const ledgerCapped = (txnsFromLoad: number): boolean => txnsFromLoad >= (LIST_CAPS.fin_transactions?.limit ?? Infinity)

/** The store's rows and the older pages together, each transaction once (the store's copy wins). */
export function withOlder(current: FinTransaction[], older: FinTransaction[]): FinTransaction[] {
  if (older.length === 0) return current
  const ids = new Set(current.map((t) => t.id))
  return [...current, ...older.filter((t) => !ids.has(t.id))]
}
