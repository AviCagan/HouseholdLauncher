import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { KeepTabs } from '@/components/shell/KeepAlive'
import { useLauncher } from '@/store/useLauncher'
import { useDesktop } from '@/lib/useDesktop'
import { useNow } from '@/lib/ticker'
import { fire } from '@/lib/haptics'
import { whenIdle } from '@/launcher/appModules'
import { NanoHeaderButton } from '@/launcher/nano/NanoButton'
import { ago, banksLine, lastChecked } from './model'
import { useFinUI, type FinTab } from './store'
import { useFinance } from './useFinance'
import { Skyline } from './ui'
import { VaultTab } from './VaultTab'
import { LedgerTab } from './LedgerTab'
import { MonthTab } from './MonthTab'
import { AlertsTab } from './AlertsTab'
import './finance.css'

/*
  The sheets (and with them the shared Sheet and its animation library) are
  fetched once the app has painted, in idle time, and mounted on first use.
*/
const loadSheets = () => import('./sheets')
const FinSheets = lazy(() => loadSheets().then((m) => ({ default: m.FinSheets })))

const TABS: { id: FinTab; label: string }[] = [
  { id: 'vault', label: 'VAULT' },
  { id: 'ledger', label: 'LEDGER' },
  { id: 'month', label: 'MONTH' },
  { id: 'alerts', label: 'ALERTS' },
]

/**
 * Finance (approved Dec 14 design: "Emerald skyline").
 *
 * The household's Chase and TD accounts, read-only: the Vault (balances and
 * cash on hand), the Ledger (every transaction), This month (spending by
 * category against last month) and Alerts. It shows money and never moves
 * any — there is no pay, transfer or send anywhere in it.
 *
 * Nano writes the rows from the banks' alert emails (docs/finance-contract.md).
 * They are in the phone's saved copy under the Calendar's rules (data/cache.ts),
 * so Finance opens at once and the live rows replace the copy behind it. The
 * app stays alive once opened, like the others, and its four sections stay
 * alive once visited.
 */
export function FinanceApp() {
  const data = useFinance()
  const desktop = useDesktop()
  const goHome = useLauncher((s) => s.goHome)
  const consumeDeepLink = useLauncher((s) => s.consumeDeepLink)
  const tab = useFinUI((s) => s.tab)
  const setTab = useFinUI((s) => s.setTab)
  const sheet = useFinUI((s) => s.sheet)
  const [sheetsWanted, setSheetsWanted] = useState(false)
  if (sheet && !sheetsWanted) setSheetsWanted(true)
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])

  // A notification about money lands where it says: { tab: 'alerts' }, say.
  useEffect(() => {
    const link = consumeDeepLink()
    const wanted = link?.tab
    if (wanted === 'vault' || wanted === 'ledger' || wanted === 'month' || wanted === 'alerts') setTab(wanted)
  }, [consumeDeepLink, setTab])

  useEffect(() => whenIdle(() => void loadSheets().catch(() => {}), 400), [])
  // Leaving the app closes its sheet.
  useEffect(() => () => useFinUI.getState().close(), [])

  const checked = lastChecked(data.accounts)
  const unseen = data.alerts.filter((a) => !data.seenIds.has(a.id)).length
  const subtitle =
    data.status === 'loading'
      ? 'Opening the vault…'
      : data.status === 'offline'
        ? 'Offline'
        : checked
          ? `${banksLine(data.accounts)} · checked ${ago(checked, now)}`
          : banksLine(data.accounts)

  return (
    <div className="fin flex h-full flex-col overflow-hidden">
      <Skyline />

      <header
        className="relative flex shrink-0 items-center justify-between"
        style={{ gap: 10, padding: 'max(var(--safe-top), 14px) 16px 0', zIndex: 2 }}
      >
        {desktop ? (
          <span style={{ width: 44 }} aria-hidden />
        ) : (
          <button
            type="button"
            className="fin-square press"
            aria-label="Back to home"
            onClick={() => {
              fire('tap')
              goHome()
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        <div className="min-w-0 flex-1 text-center">
          <h1 className="fin-deco fin-gold" style={{ margin: 0, fontSize: 30, letterSpacing: '0.08em', lineHeight: 1.05 }}>
            FINANCE
          </h1>
          <div className="fin-dim truncate" style={{ fontSize: 11, fontWeight: 600, height: 14 }}>{subtitle}</div>
        </div>
        <NanoHeaderButton
          appId="finance"
          label="Ask Nano about money"
          className="fin-square press"
          fallback={<span style={{ width: 44, height: 44, flex: 'none' }} aria-hidden />}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
            <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
          </svg>
        </NanoHeaderButton>
      </header>

      <KeepTabs
        active={tab}
        className="relative min-h-0 flex-1"
        paneClassName="absolute inset-0 scroll-y"
        render={(key) => (
          <div className="mx-auto w-full max-w-[560px]" style={{ paddingBottom: 'calc(var(--safe-bottom) + 96px)' }}>
            {key === 'ledger' ? (
              <LedgerTab data={data} />
            ) : key === 'month' ? (
              <MonthTab data={data} />
            ) : key === 'alerts' ? (
              <AlertsTab data={data} />
            ) : (
              <VaultTab data={data} />
            )}
          </div>
        )}
      />

      <nav aria-label="Finance sections" className="fin-nav lg:mx-auto lg:max-w-[536px]">
        {TABS.map((t) => {
          const on = t.id === tab
          return (
            <button
              key={t.id}
              type="button"
              aria-current={on ? 'page' : undefined}
              aria-label={t.id === 'alerts' && unseen ? `Alerts, ${unseen} not seen` : undefined}
              onClick={() => {
                if (on) return
                fire('snap')
                setTab(t.id)
              }}
            >
              {t.label}
              {t.id === 'alerts' && unseen > 0 && <span className="fin-count" aria-hidden>{unseen > 9 ? '9+' : unseen}</span>}
            </button>
          )
        })}
      </nav>

      {sheetsWanted && (
        <Suspense fallback={null}>
          <FinSheets data={data} />
        </Suspense>
      )}
    </div>
  )
}
