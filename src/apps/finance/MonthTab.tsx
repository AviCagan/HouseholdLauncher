import { useMemo } from 'react'
import { useNow } from '@/lib/ticker'
import { useNanoScreen } from '@/launcher/nano/context'
import { fire } from '@/lib/haptics'
import { barPercent, money, monthView } from './model'
import { useFinUI } from './store'
import type { FinanceData } from './useFinance'
import { Caps, Notice } from './ui'

/**
 * This month: spending by category so far, against the whole of last month,
 * as plain bars — gold for this month, hatched for last. A category opens the
 * ledger filtered to it.
 */
export function MonthTab({ data }: { data: FinanceData }) {
  useNanoScreen('this month')
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])
  const setFilter = useFinUI((s) => s.setFilter)
  const setTab = useFinUI((s) => s.setTab)
  const view = useMemo(() => monthView(data.txns, now), [data.txns, now])
  const totalScale = Math.max(view.totalNow, view.totalLast, 1)

  return (
    <div className="fin-month" style={{ padding: '18px 16px 0' }}>
      <div style={{ textAlign: 'center' }}>
        <Caps size={14} spacing={0.34}>{view.month} so far</Caps>
        <div className="fin-deco" style={{ fontSize: 40, lineHeight: 1.15, height: 46 }}>
          {data.status === 'ready' ? money(view.totalNow) : '—'}
        </div>
        <div className="fin-dim" style={{ fontSize: 12.5, fontWeight: 600 }}>
          {view.lastMonth}: {money(view.totalLast, { whole: true })} in all · {money(view.lastByNow, { whole: true })} by this day
        </div>
      </div>

      {data.status === 'loading' && <Notice title="Adding it up…" />}
      {data.status === 'offline' && <Notice title="Can't reach the household">This shows once the connection is back.</Notice>}

      {data.status === 'ready' && view.rows.length === 0 && (
        <Notice title="No spending yet">Each category's bar fills in as Nano adds the month's transactions.</Notice>
      )}

      {view.rows.length > 0 && (
        <>
          <div style={{ marginTop: 20 }}>
            <Bars now={view.totalNow} last={view.totalLast} scale={totalScale} label={`All spending: ${money(view.totalNow)} this month, ${money(view.totalLast)} last month`} />
            <div className="fin-dim" style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: 11.5, fontWeight: 600 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="fin-bar" style={{ width: 16, height: 8, display: 'inline-block' }}><span style={{ width: '100%' }} /></span>
                {view.month}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="fin-bar fin-bar-last" style={{ width: 16, height: 8, display: 'inline-block' }}><span style={{ width: '100%' }} /></span>
                {view.lastMonth}
              </span>
            </div>
          </div>

          <div style={{ marginTop: 12 }}>
            {view.rows.map((r) => (
              <button
                key={r.category}
                type="button"
                onClick={() => {
                  fire('tap')
                  setFilter({ category: r.category, accountId: null, query: '' })
                  setTab('ledger')
                }}
                style={{ display: 'block', width: '100%', padding: '12px 0 10px', borderBottom: '1px solid var(--fin-rule)', background: 'transparent', color: 'var(--fin-ink)', textAlign: 'left' }}
              >
                <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                  <span className="truncate" style={{ fontSize: 14, fontWeight: 700 }}>{r.category}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {money(r.now, { whole: true })}
                    <span className="fin-dim" style={{ fontWeight: 600 }}> · {money(r.last, { whole: true })}</span>
                  </span>
                </span>
                <Bars now={r.now} last={r.last} scale={view.scale} label={`${r.category}: ${money(r.now)} this month, ${money(r.last)} last month`} />
              </button>
            ))}
          </div>

          <p className="fin-dim" style={{ marginTop: 14, fontSize: 11.5, lineHeight: 1.45 }}>
            Spending is money out, less refunds. Transfers between your own accounts and income aren't counted.
            {' '}{view.lastMonth} is the whole month; {view.month} is so far.
          </p>
        </>
      )}
    </div>
  )
}

function Bars({ now, last, scale, label }: { now: number; last: number; scale: number; label: string }) {
  return (
    <span role="img" aria-label={label} style={{ display: 'grid', gap: 3, marginTop: 6 }}>
      <span className="fin-bar block">
        <span style={{ width: `${barPercent(now, scale)}%` }} />
      </span>
      <span className="fin-bar fin-bar-last block">
        <span style={{ width: `${barPercent(last, scale)}%` }} />
      </span>
    </span>
  )
}
