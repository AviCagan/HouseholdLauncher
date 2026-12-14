import { useMemo } from 'react'
import { useNow } from '@/lib/ticker'
import { useNanoScreen } from '@/launcher/nano/context'
import { fire } from '@/lib/haptics'
import type { FinAccount } from '@/data/types'
import { BANK, KIND, accountTag, ago, alertText, barPercent, heldCents, money, monthView, vaultTotals } from './model'
import { markSeen } from './actions'
import { useFinUI } from './store'
import type { FinanceData } from './useFinance'
import { Caps, Diamond, Notice, VaultFrame } from './ui'

/**
 * The Vault (approved mockup's home): cash on hand in the plaque, a card per
 * account with its balance and when it was last seen, what's left after the
 * cards, the newest alert not yet seen, and this month at a glance.
 */
export function VaultTab({ data }: { data: FinanceData }) {
  useNanoScreen('vault')
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])
  const showHidden = useFinUI((s) => s.showHidden)
  const setShowHidden = useFinUI((s) => s.setShowHidden)
  const setTab = useFinUI((s) => s.setTab)
  const open = useFinUI((s) => s.open)
  const { accounts, txns, alerts, seenIds, me, status } = data

  const onShow = accounts.filter((a) => !a.hidden)
  const hidden = accounts.filter((a) => a.hidden)
  const totals = useMemo(() => vaultTotals(accounts), [accounts])
  const fresh = useMemo(() => alerts.filter((a) => !seenIds.has(a.id)), [alerts, seenIds])
  const month = useMemo(() => monthView(txns, now), [txns, now])
  const top = fresh[0]
  const topText = top ? alertText(top, accounts, txns, now) : null
  const counting = status === 'loading'

  return (
    <div className="fin-vault" style={{ paddingTop: 66 }}>
      <div style={{ margin: '0 40px' }}>
        <VaultFrame label="Cash on hand">
          <Caps size={14} spacing={0.34}>Cash on hand</Caps>
          <div className="fin-deco" style={{ marginTop: 2, fontSize: 44, lineHeight: 1.15, height: 51, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {counting ? <span className="fin-dim" style={{ fontSize: 26 }}>Counting…</span> : totals.cash == null ? '—' : money(totals.cash)}
          </div>
        </VaultFrame>
      </div>

      {status === 'offline' && (
        <Notice title="Can't reach the household">
          Finance doesn't keep a copy on this phone, so the balances show once the connection is back.
        </Notice>
      )}
      {status === 'missing' && (
        <Notice title="Finance isn't set up yet">
          Its tables come with the household's 032 finance migration. Nothing to do on this phone.
        </Notice>
      )}
      {status === 'ready' && accounts.length === 0 && (
        <Notice title="Nothing in the vault yet">
          Nano fills it in from the Chase and TD alert emails as they arrive. Nothing here ever moves money.
        </Notice>
      )}

      {(counting || onShow.length > 0) && (
        <div style={{ padding: '26px 16px 0', display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          {counting
            ? [0, 1].map((i) => <div key={i} className="fin-card fin-skeleton" style={{ height: 96 }} aria-hidden />)
            : (
              <>
                {onShow.map((a) => (
                  <AccountCard key={a.id} account={a} now={now} onOpen={() => open({ kind: 'account', id: a.id })} />
                ))}
                {totals.hasCards && totals.net != null && (
                  <div className="fin-card" style={{ minHeight: 96 }}>
                    <Caps>After cards</Caps>
                    <div style={{ marginTop: 4, fontSize: 20, fontWeight: 700 }} className={totals.net < 0 ? 'fin-out' : ''}>
                      {money(totals.net, { whole: true })}
                    </div>
                    <div className="fin-dim" style={{ fontSize: 11, fontWeight: 600 }}>cash less {money(totals.owed, { whole: true })} on cards</div>
                  </div>
                )}
              </>
            )}
        </div>
      )}

      {top && topText && (
        <div className="fin-band" style={{ display: 'flex', alignItems: 'center', gap: 12, margin: '18px 16px 0', padding: '10px 12px' }}>
          <Diamond />
          <button
            type="button"
            className="min-w-0 flex-1 text-left"
            style={{ background: 'transparent', color: 'inherit' }}
            onClick={() => {
              fire('tap')
              if (top.transaction_id) open({ kind: 'transaction', id: top.transaction_id })
              else setTab('alerts')
            }}
          >
            <span className="block truncate" style={{ fontSize: 13, fontWeight: 800 }}>{topText.title}</span>
            <span className="fin-band-dim block truncate" style={{ fontSize: 12, fontWeight: 600 }}>{topText.sub}</span>
          </button>
          <button type="button" className="fin-band-button press" onClick={() => void markSeen([top.id], me)} aria-label={`Mark seen: ${topText.title}`}>
            Seen
          </button>
        </div>
      )}

      {fresh.length > 1 && (
        <button
          type="button"
          className="fin-dashed press"
          onClick={() => {
            fire('tap')
            setTab('alerts')
          }}
          style={{ display: 'flex', width: 'calc(100% - 32px)', justifyContent: 'space-between', alignItems: 'center', gap: 10, margin: '14px 16px 0', padding: '10px 12px', background: 'transparent', color: 'var(--fin-ink)', textAlign: 'left' }}
        >
          <span>
            <span className="block" style={{ fontSize: 13, fontWeight: 700 }}>
              {fresh.length - 1} more {fresh.length - 1 === 1 ? 'alert' : 'alerts'} not seen
            </span>
            <span className="fin-dim block" style={{ fontSize: 12, fontWeight: 600 }}>Newest {ago(fresh[1].as_of, now)}</span>
          </span>
          <Caps spacing={0.2}>Alerts</Caps>
        </button>
      )}

      {status === 'ready' && (month.totalNow > 0 || month.totalLast > 0) && (
        <button
          type="button"
          onClick={() => {
            fire('tap')
            setTab('month')
          }}
          style={{ display: 'block', width: 'calc(100% - 32px)', margin: '20px 16px 0', background: 'transparent', color: 'var(--fin-ink)', textAlign: 'left' }}
        >
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12, fontWeight: 600 }}>
            <Caps>This month</Caps>
            <span>
              {money(month.totalNow, { whole: true })} of {money(month.totalLast, { whole: true })} last month
            </span>
          </span>
          <span
            className="fin-bar block"
            role="img"
            aria-label={`${month.totalLast > 0 ? Math.round((month.totalNow / month.totalLast) * 100) : 100} percent of last month's spending so far`}
            style={{ marginTop: 6 }}
          >
            <span style={{ width: `${barPercent(month.totalNow, Math.max(month.totalNow, month.totalLast))}%` }} />
          </span>
        </button>
      )}

      {hidden.length > 0 && (
        <div style={{ padding: '18px 16px 0' }}>
          <button
            type="button"
            className="fin-dim"
            style={{ background: 'transparent', fontSize: 12.5, fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}
            onClick={() => {
              fire('tap')
              setShowHidden(!showHidden)
            }}
          >
            {showHidden ? 'Hide' : 'Show'} {hidden.length} hidden {hidden.length === 1 ? 'account' : 'accounts'}
          </button>
          {showHidden && (
            <div style={{ paddingTop: 10, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, opacity: 0.7 }}>
              {hidden.map((a) => (
                <AccountCard key={a.id} account={a} now={now} onOpen={() => open({ kind: 'account', id: a.id })} />
              ))}
            </div>
          )}
        </div>
      )}

      <p className="fin-dim" style={{ margin: '26px 16px 0', textAlign: 'center', fontSize: 11, fontWeight: 600 }}>
        Read only · Finance never moves money
      </p>
    </div>
  )
}

function AccountCard({ account: a, now, onOpen }: { account: FinAccount; now: Date; onOpen: () => void }) {
  const held = heldCents(a)
  return (
    <button
      type="button"
      className="fin-card press"
      style={{ minHeight: 96 }}
      onClick={() => {
        fire('tap')
        onOpen()
      }}
      aria-label={`${a.nickname}, ${BANK[a.institution]} ${KIND[a.kind].toLowerCase()} ending ${a.last4}: ${held == null ? 'no balance yet' : money(held)}`}
    >
      <Caps className="block truncate">{a.nickname}</Caps>
      <span className={`block ${held != null && held < 0 ? 'fin-out' : ''}`} style={{ marginTop: 4, fontSize: 20, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {held == null ? '—' : money(held)}
      </span>
      <span className="fin-dim block truncate" style={{ fontSize: 11, fontWeight: 600 }}>
        {BANK[a.institution]} {KIND[a.kind].toLowerCase()} {accountTag(a)}
      </span>
      <span className="fin-dim block truncate" style={{ fontSize: 11, fontWeight: 500, opacity: 0.85 }}>
        {a.balance_at ? `updated ${ago(a.balance_at, now)}` : 'no balance yet'}
      </span>
    </button>
  )
}
