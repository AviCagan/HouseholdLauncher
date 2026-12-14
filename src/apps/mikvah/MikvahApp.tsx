import { useEffect, useRef, useState } from 'react'
import { KeepTabs } from '@/components/shell/KeepAlive'
import './mikvah.css'
import type { IconName } from '@/components/primitives/Icon'
import { Sheet } from '@/components/primitives/Sheet'
import { useData } from '@/store/useData'
import { useLauncher } from '@/store/useLauncher'
import { useCurrentMember } from '@/store/useMember'
import { fire } from '@/lib/haptics'
import { useDesktop } from '@/lib/useDesktop'
import { publish } from './actions'
import { hisView, place } from './engine'
import { hebrew } from './format'
import { LogSheet } from './LogSheet'
import { queueRows } from './model'
import { useMkUI, type MkSheet, type MkTab } from './store'
import { S } from './strings'
import { Card } from './ui'
import { CalendarContext, useCalendarValue, type Calendar, type HerCalendar } from './useMikvah'
import { TodayTab } from './TodayTab'
import { CalendarTab } from './CalendarTab'
import { OnotTab } from './OnotTab'
import { HistoryTab } from './HistoryTab'
import { MoreTab } from './MoreTab'
import { HisView } from './HisView'
import { BedikotSheet, EventSheet, FlowSheet, HefsekSheet, MikvahSheet } from './sheets/log'
import { DaySheet, FlagSheet, HelpSheet, SourcesSheet, WhySheet } from './sheets/info'
import { ContactsSheet, EventsSheet, KavuaSheet, MemosSheet, PrintSheet, TripsSheet } from './sheets/lists'
import { ExportSheet, PartnerSheet, SettingsSheet, Setup } from './sheets/settings'
import { onSharedPin } from '@/lib/supabase'

/**
 * The Mikvah Calendar. Her phone keeps the calendar; his shows what hers
 * publishes. See engine/ for the calculation, model.ts for the bridge to the
 * database, and supabase/027_mikvah.sql for who may read what.
 */

const TABS: { id: MkTab; label: string; icon: IconName }[] = [
  { id: 'today', label: S.tabs.today, icon: 'sparkle' },
  { id: 'calendar', label: S.tabs.calendar, icon: 'calendar' },
  { id: 'onot', label: S.tabs.onot, icon: 'clock' },
  { id: 'history', label: S.tabs.history, icon: 'history' },
  { id: 'more', label: S.tabs.more, icon: 'grid' },
]

export function MikvahApp() {
  const cal = useCalendarValue()
  const notSetUp = useData((s) => s.missingTables.some((t) => t.startsWith('mk_')))
  const ready = useData((s) => s.ready)
  // Drawn from this phone's saved copy until the live rows land (data/cache.ts).
  const fromCopy = useData((s) => s.cachedAt !== null)
  const goHome = useLauncher((s) => s.goHome)
  const consumeDeepLink = useLauncher((s) => s.consumeDeepLink)
  const desktop = useDesktop()
  const tab = useMkUI((s) => s.tab)
  const setTab = useMkUI((s) => s.setTab)
  const scroller = useRef<HTMLDivElement>(null)

  // A reminder tapped in the notification centre lands on Today.
  useEffect(() => {
    const link = consumeDeepLink()
    if (link) setTab('today')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeDeepLink])

  // Leaving closes the sheets.
  useEffect(() => () => useMkUI.getState().closeAll(), [])

  const her = cal.role === 'her' && cal.history.length > 0 ? cal : null
  // Today's Hebrew date under the name — the quiet line the design keeps there.
  const subtitle = her && her.zmanim ? hebrew(place(her.now, her.zmanim, her.stored).onah.abs) : null
  const title =
    cal.role === 'her' ? cal.stored.tile.name || 'Calendar' : cal.role === 'him' ? cal.his.tile?.name || 'Calendar' : 'Calendar'

  function body() {
    if (notSetUp) {
      return (
        <Card tone="ask">
          <p className="text-[16px] font-semibold">{S.notSetUp.title}</p>
          <p className="mk-dim mt-1 text-[13.5px]">{S.notSetUp.body}</p>
        </Card>
      )
    }
    // A copy that shows no calendar yet may just be behind: setup waits for the live rows.
    if (!ready && (!fromCopy || cal.role === 'new')) return null
    if (cal.role === 'him') return <HisView />
    if (!her) return <NewOrSetup cal={cal} />
    return null
  }

  return (
    <CalendarContext.Provider value={cal}>
      {/*
        The approved Dec 14 chrome (Calendar-Today): a round way back, the
        calendar's own name with today's Hebrew date under it, "+ Log" on the
        right, and the five sections in a bar floating over the bottom.
        Sections stay alive once visited, scroll and all.
      */}
      <div className="mk mk-root font-inter relative flex h-full flex-col">
        <header className="flex shrink-0 items-center lg:mx-auto lg:w-full lg:max-w-[760px]" style={{ gap: 10, padding: 'max(var(--safe-top), 16px) 16px 0' }}>
          {!desktop && (
            <button
              type="button"
              onClick={() => {
                fire('tap')
                goHome()
              }}
              aria-label={S.back}
              className="grid shrink-0 place-items-center"
              style={{ width: 44, height: 44, borderRadius: 22, border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--text-dim)' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden>
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate" style={{ margin: 0, fontSize: 21, fontWeight: 800, letterSpacing: '-0.01em', lineHeight: 1.15 }}>
              {title}
            </h1>
            {(subtitle || (her && tabTitle(tab))) && (
              <div className="truncate" style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-dim)' }}>
                {her && tabTitle(tab) ? tabTitle(tab) : subtitle}
              </div>
            )}
          </div>
          {her && (
            <button
              type="button"
              onClick={() => {
                fire('tap')
                useMkUI.getState().open({ kind: 'log' })
              }}
              aria-label="Log something"
              className="shrink-0"
              style={{ height: 44, padding: '0 16px', borderRadius: 22, border: 0, background: 'var(--text)', color: 'var(--bg)', font: '800 13px Inter, system-ui, sans-serif' }}
            >
              + Log
            </button>
          )}
        </header>

        {her ? (
          <KeepTabs
            active={tab}
            className="relative min-h-0 flex-1"
            paneClassName="absolute inset-0 scroll-y px-4 pt-3"
            render={(key) => (
              <div className="mx-auto max-w-[760px]" style={key === 'today' ? undefined : { paddingBottom: 'calc(var(--safe-bottom) + 92px)' }}>
                {key === 'calendar' ? <CalendarTab /> : key === 'onot' ? <OnotTab /> : key === 'history' ? <HistoryTab /> : key === 'more' ? <MoreTab /> : <TodayTab />}
              </div>
            )}
          />
        ) : (
          <div ref={scroller} className="scroll-y min-h-0 flex-1 px-4 pt-3">
            <div key={cal.role} className="mx-auto max-w-[760px]">
              {body()}
            </div>
          </div>
        )}

        {her && (
          <nav
            aria-label="Calendar sections"
            className="mk-noprint absolute flex lg:mx-auto lg:max-w-[760px]"
            style={{ left: 12, right: 12, bottom: 'calc(var(--safe-bottom) + 12px)', padding: 5, borderRadius: 20, background: 'var(--surface)', border: '1px solid var(--border-strong)', zIndex: 20 }}
          >
            {TABS.map((t) => {
              const on = t.id === tab
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    if (on) return
                    fire('snap')
                    setTab(t.id)
                  }}
                  aria-current={on ? 'page' : undefined}
                  className="grid flex-1 place-items-center"
                  style={{
                    height: 50,
                    borderRadius: 15,
                    background: on ? 'var(--surface-3)' : 'transparent',
                    color: on ? 'var(--text)' : 'var(--text-dim)',
                    fontSize: 12.5,
                    fontWeight: on ? 800 : 600,
                  }}
                >
                  {t.label}
                </button>
              )
            })}
          </nav>
        )}

        {/* Live rows only: the saved copy may be behind (a reminder swept,
            an entry made on her other device), and his view and the reminder
            queue must never be rebuilt from it. */}
        {her && ready && <Publisher cal={her} />}
        {(her || cal.role === 'him') && <Sheets />}
      </div>
    </CalendarContext.Provider>
  )
}

const tabTitle = (t: MkTab) => (t === 'onot' ? S.onot.title : '')

/**
 * Under the shared PIN the database can't tell her from him, so her records
 * can't be saved as hers. Said plainly here rather than as a failed save.
 */
function NeedsOwnCode() {
  return (
    <div className="flex flex-col gap-3 pt-4">
      <Card>
        <p className="text-[16px] font-semibold">Sign in as yourself</p>
        <p className="mk-dim mt-1 text-[13.5px]">
          This calendar is kept to the person it belongs to, so this phone has to be signed in as you. Sign out in
          Settings › General, enter the household code again, and tap your name.
        </p>
      </Card>
    </div>
  )
}

function NewOrSetup({ cal }: { cal: Calendar }) {
  // A calendar row with no settings yet (setup stopped half way) goes
  // straight back to setup. Otherwise ask first: the partner opens this app
  // too, and must not start a calendar of his own by mistake. Only a member
  // granted the app can start one (027) — the database has the last word.
  const [starting, setStarting] = useState(cal.role === 'her')
  const [sharedPin, setSharedPin] = useState(false)
  const myName = useCurrentMember()?.display_name ?? null
  useEffect(() => {
    let live = true
    void onSharedPin().then((yes) => live && setSharedPin(yes))
    return () => {
      live = false
    }
  }, [])
  if (cal.role === 'him') return null
  if (sharedPin) return <NeedsOwnCode />
  if (starting) return <Setup />
  return (
    <div className="flex flex-col gap-3 pt-4">
      <Card onClick={() => setStarting(true)}>
        <p className="text-[16px] font-semibold">{S.setup.title}</p>
        <p className="mk-dim mt-1 text-[13.5px]">
          For the one who keeps the calendar: her dates, checks and reminders.
          {myName ? ` This makes it ${myName}’s calendar, so do it on her phone.` : ''}
        </p>
      </Card>
      <Card>
        <p className="text-[16px] font-semibold">{S.him.waiting}</p>
        <p className="mk-dim mt-1 text-[13.5px]">{S.him.waitingBody}</p>
      </Card>
    </div>
  )
}

/**
 * After every recompute, a couple of seconds later: his view and the
 * reminder queue brought in line with the calendar. Quiet; nothing to tap.
 */
function Publisher({ cal }: { cal: HerCalendar }) {
  const { result, zmanim, stored, his, me, shared, now } = cal
  const pending = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!result || !zmanim) return
    const run = () => {
      pending.current = null
      const t = Date.now()
      const snap = hisView(result, zmanim, stored, t)
      const rows = queueRows({ result, zmanim, stored, his, her: me, partner: shared.partner_id, now: t })
      void publish(snap, rows, t)
    }
    pending.current = run
    const timer = setTimeout(run, 600)
    return () => clearTimeout(timer)
  }, [result, zmanim, stored, his, me, shared.partner_id, now])

  // Logged something and closed the app straight away: send it now, not never.
  useEffect(() => {
    const flush = () => pending.current?.()
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [])
  return null
}

const SHEET_TITLE: Partial<Record<MkSheet['kind'], string>> = {
  why: S.why,
  flag: S.askRav,
  day: 'The day',
  flow: S.flow.title,
  hefsek: S.hefsek.title,
  bedikot: S.bedikot.title,
  mikvah: S.mikvah.title,
  event: 'Log',
  log: 'Log',
  events: S.more.events,
  trips: S.more.trips,
  memos: S.more.memos,
  contacts: S.more.contacts,
  kavua: S.more.kavua,
  settings: S.more.settings,
  sources: S.more.sources,
  help: S.more.help,
  share: S.more.share,
  print: S.more.print,
  export: S.more.export,
  partner: S.more.partner,
}

function Sheets() {
  const stack = useMkUI((s) => s.stack)
  const close = useMkUI((s) => s.close)
  const top = stack[stack.length - 1]
  return (
    <Sheet open={!!top} onClose={close} title={top ? SHEET_TITLE[top.kind] : undefined} maxHeight="92vh">
      {top && <div className="mk px-1 pb-6">{sheetBody(top, close)}</div>}
    </Sheet>
  )
}

function sheetBody(s: MkSheet, close: () => void) {
  switch (s.kind) {
    case 'why':
      return <WhySheet ruleId={s.ruleId} note={s.note} />
    case 'flag':
      return <FlagSheet flagKey={s.key} onDone={close} />
    case 'flow':
      return <FlowSheet onDone={close} />
    case 'hefsek':
      return <HefsekSheet onDone={close} />
    case 'bedikot':
      return <BedikotSheet cycleId={s.cycleId} />
    case 'mikvah':
      return <MikvahSheet cycleId={s.cycleId} onDone={close} />
    case 'day':
      return <DaySheet abs={s.abs} />
    case 'event':
      return <EventSheet preset={s.preset} onDone={close} />
    case 'log':
      return <LogSheet />
    case 'events':
      return <EventsSheet />
    case 'trips':
      return <TripsSheet />
    case 'memos':
      return <MemosSheet />
    case 'contacts':
      return <ContactsSheet />
    case 'kavua':
      return <KavuaSheet />
    case 'settings':
      return <SettingsSheet onDone={close} />
    case 'sources':
      return <SourcesSheet ruleId={s.ruleId} />
    case 'help':
      return <HelpSheet />
    case 'share':
      return <PrintSheet mode="rav" />
    case 'print':
      return <PrintSheet mode="calendar" />
    case 'export':
      return <ExportSheet />
    case 'partner':
      return <PartnerSheet />
  }
}
