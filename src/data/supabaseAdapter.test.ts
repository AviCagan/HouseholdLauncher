import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseAdapter } from './supabaseAdapter'
import { TABLES } from './adapter'

/**
 * The realtime wiring, against a fake client: which tables go on which
 * channel, and how many refetches a reconnect costs.
 */

interface FakeChannel {
  name: string
  tables: string[]
  subscribe: (cb: (status: string) => void) => FakeChannel
  status?: (status: string) => void
}

function fakeClient() {
  const channels: FakeChannel[] = []
  const removed: string[] = []
  const sb = {
    channel(name: string) {
      const ch: FakeChannel = {
        name,
        tables: [],
        subscribe(cb) {
          ch.status = cb
          return ch
        },
      }
      Object.assign(ch, {
        on(_kind: string, filter: { table: string }) {
          ch.tables.push(filter.table)
          return ch
        },
      })
      channels.push(ch)
      return ch
    },
    removeChannel(ch: FakeChannel) {
      removed.push(ch.name)
      return Promise.resolve('ok')
    },
  }
  return { sb: sb as unknown as SupabaseClient, channels, removed }
}

const WATCH = ['watch_shows', 'watch_seasons', 'watch_ratings', 'watch_settings']
const VIEWS = ['watch_views']

describe('supabase adapter: realtime', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // The tests run in node; the adapter only needs to listen for visibility.
    vi.stubGlobal('document', { hidden: false, addEventListener() {}, removeEventListener() {} })
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it("gives Watched its own channel, so its missing tables can't stall the rest", () => {
    const { sb, channels } = fakeClient()
    const stop = createSupabaseAdapter(sb).subscribe(() => {}, () => {})
    const main = channels.find((c) => c.name === 'household')!
    const watched = channels.find((c) => c.name === 'household-watched')!
    const views = channels.find((c) => c.name === 'household-watched-views')!
    const medschool = channels.find((c) => c.name === 'household-medschool')!
    const experiences = channels.find((c) => c.name === 'household-medschool-experiences')!
    const mikvah = channels.find((c) => c.name === 'household-mikvah')!
    const nano = channels.find((c) => c.name === 'household-nano')!
    const finance = channels.find((c) => c.name === 'household-finance')!
    expect(views.tables).toEqual(VIEWS)
    expect(watched.tables.sort()).toEqual([...WATCH].sort())
    expect(main.tables.some((t) => WATCH.includes(t) || VIEWS.includes(t))).toBe(false)
    // Med School too: its tables arrive with a migration of their own.
    expect(medschool.tables.every((t) => t.startsWith('ms_'))).toBe(true)
    expect(main.tables.some((t) => t.startsWith('ms_'))).toBe(false)
    // And its experiences (026) apart from the rest of it.
    expect(experiences.tables.sort()).toEqual(['ms_experience_logs', 'ms_experience_steps', 'ms_experiences'])
    expect(medschool.tables.some((t) => t.startsWith('ms_experience'))).toBe(false)
    // The Mikvah Calendar (027) on its own channel.
    expect(mikvah.tables.length).toBe(9)
    expect(mikvah.tables.every((t) => t.startsWith('mk_'))).toBe(true)
    expect(main.tables.some((t) => t.startsWith('mk_'))).toBe(false)
    // Nano (029) on her own channel too.
    expect(nano.tables.sort()).toEqual(['mk_nano', 'nano_asks', 'nano_settings', 'nano_status', 'things_stock'])
    // Finance (032) on its own channel: a household one migration behind loses only its live updates.
    expect(finance.tables.sort()).toEqual(['fin_accounts', 'fin_alert_seen', 'fin_alerts', 'fin_settings', 'fin_transactions'])
    expect(main.tables.some((t) => t.startsWith('fin_'))).toBe(false)
    // Every table is listened to exactly once.
    expect(
      [...main.tables, ...watched.tables, ...views.tables, ...medschool.tables, ...experiences.tables, ...mikvah.tables, ...nano.tables, ...finance.tables].sort(),
    ).toEqual([...TABLES].sort())
    stop()
  })

  it('refetches once when the channels come back together', () => {
    const { sb, channels } = fakeClient()
    const resync = vi.fn()
    const stop = createSupabaseAdapter(sb).subscribe(() => {}, resync)
    for (const c of channels) c.status?.('SUBSCRIBED')
    vi.advanceTimersByTime(100)
    expect(resync).toHaveBeenCalledTimes(1)
    // A channel that rejoins on its own later still gets its refetch.
    channels[1].status?.('SUBSCRIBED')
    vi.advanceTimersByTime(100)
    expect(resync).toHaveBeenCalledTimes(2)
    stop()
  })

  it('removes every channel and drops a pending refetch on stop', () => {
    const { sb, channels, removed } = fakeClient()
    const resync = vi.fn()
    const stop = createSupabaseAdapter(sb).subscribe(() => {}, resync)
    channels[0].status?.('SUBSCRIBED')
    stop()
    vi.advanceTimersByTime(100)
    expect(resync).not.toHaveBeenCalled()
    expect(removed.sort()).toEqual(channels.map((c) => c.name).sort())
  })
})

describe('supabase adapter: lists', () => {
  /** A query builder that records what it was asked for and answers with no rows. */
  function recordingClient() {
    const asked: { table: string; calls: string[] }[] = []
    const sb = {
      from(table: string) {
        const entry = { table, calls: [] as string[] }
        asked.push(entry)
        const q: Record<string, unknown> = {}
        for (const m of ['select', 'order', 'limit', 'eq', 'lte']) {
          q[m] = (...args: unknown[]) => {
            entry.calls.push(`${m}(${args.map((a) => JSON.stringify(a)).join(',')})`)
            return q
          }
        }
        q.then = (resolve: (v: unknown) => void) => resolve({ data: [], error: null })
        return q
      },
    }
    return { sb: sb as unknown as SupabaseClient, asked }
  }

  it('fetches the tables that only grow newest first, capped', async () => {
    const { sb, asked } = recordingClient()
    const adapter = createSupabaseAdapter(sb)
    await adapter.list('fin_transactions')
    await adapter.list('fin_alerts')
    await adapter.list('activity_log')
    await adapter.list('fin_accounts')
    expect(asked[0].calls).toEqual(['select("*")', 'order("posted_at",{"ascending":false})', 'limit(1000)'])
    expect(asked[1].calls).toEqual(['select("*")', 'order("as_of",{"ascending":false})', 'limit(300)'])
    expect(asked[2].calls).toEqual(['select("*")', 'order("created_at",{"ascending":false})', 'limit(200)'])
    // Everything else comes whole.
    expect(asked[3].calls).toEqual(['select("*")'])
  })

  it('pages a capped table backwards for "Load older", and nothing else', async () => {
    const { sb, asked } = recordingClient()
    const adapter = createSupabaseAdapter(sb)
    await adapter.listOlder!('fin_transactions', '2026-01-05T12:00:00.000Z', 500)
    expect(asked[0].calls).toEqual(['select("*")', 'lte("posted_at","2026-01-05T12:00:00.000Z")', 'order("posted_at",{"ascending":false})', 'limit(500)'])
    expect(await adapter.listOlder!('fin_accounts', 'x', 10)).toEqual([])
    expect(asked).toHaveLength(1)
  })
})
