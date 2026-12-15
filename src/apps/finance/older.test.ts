import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useData } from '@/store/useData'
import type { DataAdapter } from '@/data/adapter'
import type { FinTransaction } from '@/data/types'
import { OLDER_PAGE, ledgerCapped, useFinOlder, withOlder } from './older'

vi.mock('sonner', () => ({ toast: Object.assign(() => {}, { error: () => {}, success: () => {} }) }))

/* "Load older": paging the Ledger past the newest 1,000, with made-up rows. */
const txn = (n: number, day: number): FinTransaction => ({
  id: `t${n}`,
  account_id: 'a1',
  posted_at: new Date(2026, 0, day, 12).toISOString(),
  amount_cents: -100 * n,
  merchant: `Shop ${n}`,
  description: null,
  category: null,
  category_by: null,
  source: 'email',
  source_ref: n.toString(16).padStart(64, '0'),
  created_by: null,
  updated_by: null,
  created_at: new Date(2026, 0, day, 12).toISOString(),
  updated_at: new Date(2026, 0, day, 12).toISOString(),
})

function adapterWith(listOlder?: DataAdapter['listOlder']): DataAdapter {
  return {
    kind: 'supabase',
    list: async () => [] as never,
    insert: async (_t, row) => row,
    update: async () => null,
    remove: async () => {},
    claim: async () => ({ won: false }),
    unclaim: async () => null,
    steal: async () => ({ won: false }),
    completeRecurring: async () => ({ won: false }),
    subscribe: () => () => {},
    ...(listOlder ? { listOlder } : {}),
  }
}

beforeEach(() => useFinOlder.setState({ rows: [], loading: false, done: false, failed: false }))

describe('the Ledger past its first 1,000', () => {
  it('offers older ones only when the first load stopped at its cap', () => {
    expect(ledgerCapped(999)).toBe(false)
    expect(ledgerCapped(1000)).toBe(true)
  })

  it('shows each transaction once, the freshly loaded copy winning', () => {
    const now = [txn(1, 20), { ...txn(2, 19), category: 'Dining' }]
    expect(withOlder(now, [txn(2, 19), txn(3, 18)]).map((t) => `${t.id}:${t.category}`)).toEqual(['t1:null', 't2:Dining', 't3:null'])
    expect(withOlder(now, [])).toBe(now)
  })

  it('asks for the page before the oldest row on screen, and keeps only the new ones', async () => {
    const listOlder = vi.fn(async () => [txn(5, 10), txn(6, 9)] as never)
    useData.setState({ adapter: adapterWith(listOlder) })
    const loaded = [txn(4, 12), txn(5, 10)]
    await useFinOlder.getState().loadMore(loaded)
    expect(listOlder).toHaveBeenCalledWith('fin_transactions', txn(5, 10).posted_at, OLDER_PAGE)
    expect(useFinOlder.getState().rows.map((t) => t.id)).toEqual(['t6'])
    // A short page means that's everything.
    expect(useFinOlder.getState().done).toBe(true)
  })

  it('keeps going while pages come back full', async () => {
    const full = Array.from({ length: OLDER_PAGE }, (_, i) => txn(100 + i, 5))
    useData.setState({ adapter: adapterWith(async () => full as never) })
    await useFinOlder.getState().loadMore([txn(1, 20)])
    expect(useFinOlder.getState().rows).toHaveLength(OLDER_PAGE)
    expect(useFinOlder.getState().done).toBe(false)
  })

  it('says so when a page fails, and logs only the error code and message', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    useData.setState({
      adapter: adapterWith(async () => {
        throw { code: '57014', message: 'canceling statement', details: 'Failing row contains (secret)' }
      }),
    })
    await useFinOlder.getState().loadMore([txn(1, 20)])
    expect(useFinOlder.getState().failed).toBe(true)
    expect(JSON.stringify(spy.mock.calls)).not.toContain('Failing row')
    expect(spy).toHaveBeenCalledWith('[fin_transactions]', '57014', 'canceling statement')
    spy.mockRestore()
  })

  it('does nothing on an adapter that lists everything anyway', async () => {
    useData.setState({ adapter: adapterWith() })
    await useFinOlder.getState().loadMore([txn(1, 20)])
    expect(useFinOlder.getState()).toMatchObject({ rows: [], loading: false, failed: false })
  })
})
