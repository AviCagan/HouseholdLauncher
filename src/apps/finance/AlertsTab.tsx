import { useMemo } from 'react'
import { useNow } from '@/lib/ticker'
import { useNanoItem, useNanoScreen } from '@/launcher/nano/context'
import { fire } from '@/lib/haptics'
import type { FinAlert } from '@/data/types'
import { alertText, money } from './model'
import { markSeen, markUnseen } from './actions'
import { useFinUI } from './store'
import type { FinanceData } from './useFinance'
import { Caps, Diamond, Notice } from './ui'

/**
 * Alerts: charges over the line, Nano's "unusual" flags, low balances and
 * overdrafts, newest first. Each member marks their own as seen; the lines
 * themselves (over $500, under $100) are set here.
 */
export function AlertsTab({ data }: { data: FinanceData }) {
  useNanoScreen('alerts')
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])
  const open = useFinUI((s) => s.open)
  const { alerts, accounts, txns, seenIds, me, settings, status } = data
  const fresh = alerts.filter((a) => !seenIds.has(a.id))
  const newest = alerts[0]
  // Only which alert, never its amount: what's open goes into Nano's request
  // when one is asked, and she can look the rest up herself.
  useNanoItem(newest ? { table: 'fin_alerts', id: newest.id, title: null } : null)

  return (
    <div className="fin-alerts" style={{ paddingTop: 14 }}>
      <div className="fin-dashed" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '0 16px', padding: '10px 12px' }}>
        <span className="min-w-0 flex-1" style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.35 }}>
          Alerts for charges over <b className="fin-gold">{money(settings.alert_over_cents, { whole: true })}</b> and checking or savings under{' '}
          <b className="fin-gold">{money(settings.low_balance_cents, { whole: true })}</b>
        </span>
        <button
          type="button"
          className="fin-button press"
          onClick={() => {
            fire('tap')
            open({ kind: 'lines' })
          }}
        >
          Change
        </button>
      </div>

      {status === 'loading' && <Notice title="Opening the alerts…" />}
      {status === 'offline' && <Notice title="Can't reach the household">Alerts show once the connection is back.</Notice>}
      {status === 'ready' && alerts.length === 0 && (
        <Notice title="No alerts">Big charges, low balances and anything Nano finds odd show up here.</Notice>
      )}

      {alerts.length > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '18px 16px 6px' }}>
          <Caps>{fresh.length ? `${fresh.length} not seen` : 'All seen'}</Caps>
          {fresh.length > 1 && (
            <button
              type="button"
              className="fin-gold"
              style={{ background: 'transparent', fontSize: 12.5, fontWeight: 700, minHeight: 32 }}
              onClick={() => void markSeen(fresh.map((a) => a.id), me)}
            >
              Mark all seen
            </button>
          )}
        </div>
      )}

      <div style={{ display: 'grid', gap: 10, padding: '0 16px' }}>
        {alerts.map((a) => (
          <AlertCard
            key={a.id}
            alert={a}
            seen={seenIds.has(a.id)}
            text={alertText(a, accounts, txns, now)}
            onOpen={() => {
              fire('tap')
              open(a.transaction_id ? { kind: 'transaction', id: a.transaction_id } : { kind: 'account', id: a.account_id })
            }}
            onSeen={() => void markSeen([a.id], me)}
            onUnseen={() => void markUnseen(a.id, me)}
          />
        ))}
      </div>
    </div>
  )
}

function AlertCard({
  alert,
  seen,
  text,
  onOpen,
  onSeen,
  onUnseen,
}: {
  alert: FinAlert
  seen: boolean
  text: ReturnType<typeof alertText>
  onOpen: () => void
  onSeen: () => void
  onUnseen: () => void
}) {
  return (
    <div
      className={seen ? 'fin-card' : 'fin-band'}
      style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', opacity: seen ? 0.72 : 1 }}
    >
      <Diamond mark={alert.kind === 'unusual' ? '?' : '!'} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left" style={{ background: 'transparent', color: 'inherit' }}>
        <span className={seen ? 'fin-caps block' : 'block'} style={{ fontSize: 11, letterSpacing: '0.14em', fontWeight: 700, fontFamily: "'Poiret One', Inter, sans-serif", textTransform: 'uppercase' }}>
          {text.tag}
        </span>
        <span className="block truncate" style={{ fontSize: 13.5, fontWeight: 800 }}>{text.title}</span>
        <span className={`${seen ? 'fin-dim' : 'fin-band-dim'} block`} style={{ fontSize: 12, fontWeight: 600, lineHeight: 1.3 }}>{text.sub}</span>
      </button>
      {seen ? (
        <button
          type="button"
          onClick={onUnseen}
          aria-label={`Seen. Mark not seen: ${text.title}`}
          className="fin-gold"
          style={{ flex: 'none', height: 44, padding: '0 6px', background: 'transparent', fontSize: 12, fontWeight: 700 }}
        >
          ✓ Seen
        </button>
      ) : (
        <button type="button" className="fin-band-button press" onClick={onSeen} aria-label={`Mark seen: ${text.title}`}>
          Seen
        </button>
      )}
    </div>
  )
}
