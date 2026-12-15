import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNow } from '@/lib/ticker'
import { useNanoScreen } from '@/launcher/nano/context'
import { fire } from '@/lib/haptics'
import type { FinAccount, FinTransaction } from '@/data/types'
import { accountTag, categoriesInUse, categoryOf, filterLedger, groupByDay, money, sums } from './model'
import { useFinUI } from './store'
import { useFinOlder } from './older'
import type { FinanceData } from './useFinance'
import { Caps, Notice } from './ui'

/** Rows drawn at first, and how many more each time the end of the list comes into view. */
const PAGE = 120

/**
 * The Ledger: every transaction, newest first, in days. Searchable (merchant,
 * note, category, account, amount) and filtered by account and category.
 * A row opens its details, where a member can fix the category.
 */
export function LedgerTab({ data }: { data: FinanceData }) {
  useNanoScreen('ledger')
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])
  const filter = useFinUI((s) => s.filter)
  const setFilter = useFinUI((s) => s.setFilter)
  const open = useFinUI((s) => s.open)
  const { accounts, txns, status, capped } = data
  const older = useFinOlder()

  const shown = useMemo(() => filterLedger(txns, accounts, filter), [txns, accounts, filter])
  const totals = useMemo(() => sums(shown), [shown])
  const cats = useMemo(() => categoriesInUse(txns), [txns])
  const byId = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts])

  // Draw a page at a time: a year of rows is a lot of DOM for a phone to build at once.
  const [limit, setLimit] = useState(PAGE)
  const filterKey = `${filter.query}|${filter.accountId}|${filter.category}`
  const [seenKey, setSeenKey] = useState(filterKey)
  if (seenKey !== filterKey) {
    setSeenKey(filterKey)
    setLimit(PAGE)
  }
  const days = useMemo(() => groupByDay(shown.slice(0, limit), now), [shown, limit, now])
  const sentinel = useRef<HTMLDivElement>(null)
  const more = shown.length > limit
  useEffect(() => {
    const el = sentinel.current
    if (!el || !more) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((n) => n + PAGE)
    }, { rootMargin: '600px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [more, limit])

  const filtered = filter.query.trim() !== '' || filter.accountId !== null || filter.category !== null

  return (
    <div className="fin-ledger" style={{ paddingTop: 12 }}>
      <div style={{ position: 'relative', margin: '0 16px' }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden className="fin-gold" style={{ position: 'absolute', left: 12, top: 13 }}>
          <path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z M20 20l-4.2-4.2" />
        </svg>
        <input
          className="fin-field"
          type="search"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          aria-label="Search transactions"
          placeholder="Merchant, amount or category"
          value={filter.query}
          onChange={(e) => setFilter({ query: e.target.value })}
        />
        {filter.query && (
          <button
            type="button"
            aria-label="Clear the search"
            className="fin-gold"
            onClick={() => {
              fire('tap')
              setFilter({ query: '' })
            }}
            style={{ position: 'absolute', right: 4, top: 4, width: 36, height: 36, display: 'grid', placeItems: 'center', background: 'transparent' }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
      </div>

      {accounts.length > 1 && (
        <div className="fin-chips" role="group" aria-label="Account" style={{ marginTop: 10 }}>
          <Chip on={filter.accountId === null} onClick={() => setFilter({ accountId: null })}>All accounts</Chip>
          {accounts.map((a) => (
            <Chip key={a.id} on={filter.accountId === a.id} onClick={() => setFilter({ accountId: filter.accountId === a.id ? null : a.id })}>
              {a.nickname} {accountTag(a)}
            </Chip>
          ))}
        </div>
      )}
      {cats.length > 1 && (
        <div className="fin-chips" role="group" aria-label="Category" style={{ marginTop: 6 }}>
          <Chip on={filter.category === null} onClick={() => setFilter({ category: null })}>All categories</Chip>
          {cats.map((c) => (
            <Chip key={c} on={filter.category === c} onClick={() => setFilter({ category: filter.category === c ? null : c })}>
              {c}
            </Chip>
          ))}
        </div>
      )}

      {status === 'loading' && <Notice title="Opening the ledger…" />}
      {status === 'offline' && <Notice title="Can't reach the household">The ledger shows once the connection is back.</Notice>}
      {status === 'ready' && txns.length === 0 && <Notice title="No transactions yet">Nano adds each one from the bank alert emails.</Notice>}

      {txns.length > 0 && (
        <>
          <div className="fin-dim" style={{ margin: '12px 16px 0', fontSize: 12, fontWeight: 600 }} aria-live="polite">
            {shown.length === 0
              ? 'Nothing matches'
              : `${shown.length.toLocaleString('en-US')} ${shown.length === 1 ? 'transaction' : 'transactions'} · ${money(totals.out)} out · ${money(totals.in)} in`}
            {filtered && shown.length === 0 && (
              <>
                {' · '}
                <button
                  type="button"
                  className="fin-gold"
                  style={{ background: 'transparent', fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3 }}
                  onClick={() => {
                    fire('tap')
                    setFilter({ query: '', accountId: null, category: null })
                  }}
                >
                  clear the filters
                </button>
              </>
            )}
          </div>

          <div style={{ padding: '4px 16px 0' }}>
            {days.map((day) => (
              <section key={day.key} className="fin-day" aria-label={day.label}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', padding: '16px 0 4px' }}>
                  <Caps size={13}>{day.label}</Caps>
                  {day.out > 0 && <span className="fin-dim" style={{ fontSize: 12, fontWeight: 600 }}>{money(day.out)} out</span>}
                </div>
                {day.items.map((t) => (
                  <Row key={t.id} t={t} account={byId.get(t.account_id)} onOpen={() => open({ kind: 'transaction', id: t.id })} />
                ))}
              </section>
            ))}
            {more && <div ref={sentinel} style={{ height: 1 }} aria-hidden />}
            {!more && capped && (
              <div style={{ padding: '18px 0 0', textAlign: 'center' }}>
                {older.done ? (
                  <p className="fin-dim" style={{ fontSize: 12 }}>That's every transaction.</p>
                ) : (
                  <>
                    <button
                      type="button"
                      className="fin-button press"
                      disabled={older.loading}
                      onClick={() => {
                        fire('tap')
                        void older.loadMore(txns)
                      }}
                    >
                      {older.loading ? 'Loading…' : 'Load older'}
                    </button>
                    <p className="fin-dim" style={{ marginTop: 8, fontSize: 12 }}>
                      {older.failed ? "Couldn't load them. Check the connection and try again." : `${txns.length.toLocaleString('en-US')} loaded so far`}
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className="fin-chip"
      aria-pressed={on}
      onClick={() => {
        fire('snap')
        onClick()
      }}
    >
      {children}
    </button>
  )
}

function Row({ t, account, onOpen }: { t: FinTransaction; account: FinAccount | undefined; onOpen: () => void }) {
  const out = t.amount_cents < 0
  return (
    <button
      type="button"
      className="fin-row"
      onClick={() => {
        fire('tap')
        onOpen()
      }}
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate" style={{ fontSize: 14.5, fontWeight: 700 }}>{t.merchant}</span>
        <span className="fin-dim block truncate" style={{ fontSize: 12, fontWeight: 600 }}>
          {account ? `${account.nickname} ${accountTag(account)}` : 'An account'} · <span className={t.category ? 'fin-gold' : ''}>{categoryOf(t)}</span>
        </span>
      </span>
      <span className={`shrink-0 ${out ? '' : 'fin-in'}`} style={{ fontSize: 14.5, fontWeight: 700 }}>
        {money(t.amount_cents, { sign: true })}
      </span>
    </button>
  )
}
