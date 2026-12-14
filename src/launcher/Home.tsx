import { useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Icon } from '@/components/primitives/Icon'
import { useCurrentMember, useTiles, useUnreadCount, memberCanUse, type LauncherTile } from '@/store/useMember'
import { useLauncher } from '@/store/useLauncher'
import { useData, dataActions } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import { fire } from '@/lib/haptics'
import { useNow } from '@/lib/ticker'
import { normalizeUrgency } from '@/data/types'
import { prefetchApp } from './appModules'
import {
  financeTile,
  homeGreeting,
  inventoryLine,
  oweTile,
  plural,
  thingsTile,
  tonightLine,
  watchedLine,
  wordTile,
} from './homeTiles'
import { describeQuickAdd, parseQuickAdd, type QuickAdd } from './quickAdd'
import './home.css'

/**
 * The launcher home screen (approved design, Dec 14: "Home with live tiles").
 *
 * A greeting, one line that adds to any list, and a tile per app that says
 * the one thing worth knowing from it — each tile drawn in its own app's
 * look, so the grid reads at a glance. Things is the wide tile across the top;
 * the rest follow in this member's order. Hidden apps are left out here
 * rather than upstream so Settings can still list them with their switch off.
 *
 * Speed: nothing animates in. The screen paints complete on the first frame
 * and every tile is a plain button; pressing one fetches that app's code
 * (pointerdown, before the tap lands) if idle time hasn't already.
 *
 * Tiles are looked up by app id in TILES below. An app with no entry (a new
 * one) gets the plain tile, so adding an app never needs this screen changed
 * first.
 */
export function Home() {
  const member = useCurrentMember()
  const tiles = useTiles()
  const unread = useUnreadCount()
  const openApp = useLauncher((s) => s.openApp)
  const setInbox = useLauncher((s) => s.setInbox)
  const openSettings = useLauncher((s) => s.openSettings)
  // One Date per minute, so the tiles' lines recompute at most once a minute.
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])

  const visible = tiles.filter((t) => !t.hidden)
  const things = visible.find((t) => t.app.id === 'things')
  const rest = visible.filter((t) => t.app.id !== 'things')

  const open = (tile: LauncherTile) => {
    fire('tap')
    openApp(tile.app.id)
  }

  return (
    <div
      className="home font-inter scroll-y h-full"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      <div
        className="flex min-h-full flex-col gap-[14px]"
        style={{ padding: 'max(var(--safe-top), 18px) 16px calc(var(--safe-bottom) + 20px)' }}
      >
        <header className="flex items-end justify-between">
          <div className="min-w-0">
            <div style={{ fontSize: 13, color: 'var(--text-dim)' }}>{homeGreeting(now)}</div>
            <h1 className="truncate" style={{ margin: '2px 0 0', fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.05 }}>
              Hi, {member?.display_name ?? 'there'}
            </h1>
          </div>
          <div className="flex shrink-0 gap-2">
            <RoundButton
              label={unread > 0 ? `Notifications, ${unread} new` : 'Notifications'}
              onClick={() => {
                fire('tap')
                setInbox(true)
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.9 1.9 0 0 0 3.4 0" />
              </svg>
              {unread > 0 && (
                <span
                  aria-hidden
                  style={{ position: 'absolute', top: 6, right: 7, width: 9, height: 9, borderRadius: 5, background: '#ff5a5f', border: '2px solid var(--surface)' }}
                />
              )}
            </RoundButton>
            <RoundButton
              label="Settings"
              onClick={() => {
                fire('tap')
                openSettings('general')
              }}
            >
              <Icon name="settings" size={20} />
            </RoundButton>
          </div>
        </header>

        <QuickAddBar />

        {visible.length === 0 ? (
          <div className="grid place-items-center gap-3 px-8 py-20 text-center">
            <span style={{ color: 'var(--text-faint)', opacity: 0.5 }}>
              <Icon name="grid" size={34} />
            </span>
            <span className="text-[16px] font-semibold">No apps yet</span>
            <span className="max-w-[260px] text-[13px]" style={{ color: 'var(--text-faint)' }}>
              {tiles.length > 0
                ? 'Every app is hidden. Turn one back on in Settings → Apps.'
                : 'Ask Avi or Jackie to give you access to an app.'}
            </span>
          </div>
        ) : (
          <>
            {things && <ThingsWideTile tile={things} now={now} onOpen={() => open(things)} />}
            <div className="grid grid-cols-2 gap-3">
              {rest.map((tile) => {
                const Tile = TILES[tile.app.id] ?? PlainTile
                return <Tile key={tile.app.id} tile={tile} now={now} onOpen={() => open(tile)} />
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function RoundButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="press relative grid place-items-center"
      style={{ width: 44, height: 44, borderRadius: 22, border: '1px solid var(--border-strong)', background: 'var(--surface)', color: 'var(--text-dim)' }}
    >
      {children}
    </button>
  )
}

// --- the add line ----------------------------------------------------------------

function QuickAddBar() {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const profileId = useProfile((s) => s.profileId)
  const member = useCurrentMember()
  const access = useData((s) => s.app_access)
  const stores = useData((s) => s.stores)
  const profiles = useData((s) => s.profiles)

  async function submit(raw: string) {
    const q = parseQuickAdd(raw, {
      stores: stores.map((s) => s.name),
      people: profiles.map((p) => ({ slug: p.slug, name: p.display_name })),
    })
    if (!q) return
    const app = q.kind === 'debt' ? 'owe' : 'things'
    if (!member || !memberCanUse(member, app, access)) {
      fire('warning')
      toast(app === 'owe' ? "You don't have Owe & Owed" : "You don't have Things")
      return
    }
    setText('')
    const ok = await add(q, profileId, stores)
    if (ok) {
      fire('success')
      toast.success(describeQuickAdd(q))
    }
  }

  function listen() {
    type Recognition = { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void }
    const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition
    if (!Ctor) {
      fire('tap')
      document.getElementById('home-quick-add')?.focus()
      toast("This phone can't listen here — the keyboard's mic works.")
      return
    }
    const rec = new Ctor()
    rec.lang = navigator.language || 'en-US'
    rec.interimResults = false
    rec.onresult = (e) => {
      const said = e.results[0]?.[0]?.transcript ?? ''
      if (said) {
        setText(said)
        void submit(said)
      }
    }
    rec.onend = () => setListening(false)
    rec.onerror = () => setListening(false)
    setListening(true)
    fire('toggleOn')
    rec.start()
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit(text)
      }}
      className="flex items-center"
      style={{ gap: 10, height: 50, padding: '0 6px 0 16px', borderRadius: 25, background: 'var(--surface-2)', border: '1px solid var(--border-strong)' }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden style={{ color: 'var(--text-faint)', flex: 'none' }}>
        <path d="M12 5v14M5 12h14" />
      </svg>
      <input
        id="home-quick-add"
        aria-label="Add, find or ask"
        placeholder="milk to shopping, Sam owes me 20…"
        value={text}
        onChange={(e) => setText(e.target.value)}
        enterKeyHint="done"
        autoComplete="off"
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:opacity-60"
        style={{ border: 0, color: 'var(--text)', font: '500 15px Inter, system-ui, sans-serif' }}
      />
      <button
        type="button"
        aria-label={listening ? 'Listening' : 'Speak'}
        onClick={listen}
        className="press grid shrink-0 place-items-center"
        style={{ width: 38, height: 38, borderRadius: 19, border: 0, background: 'var(--accent)', color: '#fff', opacity: listening ? 0.7 : 1 }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
    </form>
  )
}

/** Put a parsed line where it belongs, through the same actions the apps use. */
async function add(q: QuickAdd, profileId: string | null, stores: { id: string; name: string }[]): Promise<boolean> {
  switch (q.kind) {
    case 'debt': {
      const { addDebt } = await import('@/apps/owe/actions')
      return (await addDebt({ direction: q.direction, counterparty: q.name, amountCents: q.cents, reason: q.reason, profileId })) !== null
    }
    case 'todos':
      return (await dataActions.addTodo(q.title, normalizeUrgency(q.urgency), profileId, q.dueAt)) != null
    case 'shopping_items': {
      const store = q.store ? stores.find((s) => s.name.toLowerCase() === q.store!.toLowerCase()) : undefined
      await dataActions.addShoppingItem(q.title, normalizeUrgency(q.urgency), store?.id ?? null, profileId)
      return true
    }
    case 'chores': {
      const r = q.recurrence
      const recurrence = !r
        ? null
        : r.unit === 'weekdays'
          ? { unit: 'weekdays' as const, days: (r.days ?? []) as never }
          : { unit: r.unit, count: r.count ?? 1 }
      await dataActions.addChore(q.title, normalizeUrgency(q.urgency), profileId, recurrence)
      return true
    }
    case 'wishlist_items':
      await dataActions.addWish(q.title, 3, profileId)
      return true
  }
}

// --- tiles -------------------------------------------------------------------------

interface TileProps {
  tile: LauncherTile
  now: Date
  onOpen: () => void
}

/** The button every tile is: fixed height, its own look, prefetch on press. */
function TileButton({
  tile,
  onOpen,
  style,
  label,
  className,
  children,
}: {
  tile: LauncherTile
  onOpen: () => void
  style: CSSProperties
  label: string
  /** The tile's own look, where it follows dark mode (home.css). */
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onPointerDown={() => prefetchApp(tile.app.id)}
      onClick={onOpen}
      aria-label={label}
      className={`press flex flex-col justify-between overflow-hidden text-left${className ? ` ${className}` : ''}`}
      style={{ height: 116, boxSizing: 'border-box', padding: '13px 14px', opacity: tile.supported ? 1 : 0.62, ...style }}
    >
      {children}
    </button>
  )
}

const clamp = (lines: number): CSSProperties => ({
  display: '-webkit-box',
  WebkitLineClamp: lines,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
})

function ThingsWideTile({ tile, now, onOpen }: TileProps) {
  const todos = useData((s) => s.todos)
  const chores = useData((s) => s.chores)
  const shopping = useData((s) => s.shopping_items)
  const t = useMemo(() => thingsTile(todos, chores, shopping, now), [todos, chores, shopping, now])
  const sub = `${plural(t.todos, 'to-do')} · ${plural(t.chores, 'chore')}`
  return (
    <button
      type="button"
      onPointerDown={() => prefetchApp('things')}
      onClick={onOpen}
      aria-label={`Things. ${t.headline ? `${t.headline.title} ${t.headline.tail}. ` : ''}${sub}. ${t.toBuy} to buy.${t.overdue ? ` ${t.overdue} overdue.` : ''}`}
      className="press flex items-stretch justify-between text-left"
      style={{
        height: 100,
        boxSizing: 'border-box',
        padding: '14px 16px',
        borderRadius: 18,
        border: '2.5px solid #1d1d2b',
        boxShadow: '4px 4px 0 var(--accent)',
        color: '#1d1d2b',
        backgroundColor: '#fbfbfe',
        backgroundImage: 'linear-gradient(#e7e7f3 1px, transparent 1px), linear-gradient(90deg, #e7e7f3 1px, transparent 1px)',
        backgroundSize: '18px 18px',
        opacity: tile.supported ? 1 : 0.62,
      }}
    >
      <span className="flex min-w-0 flex-col justify-between">
        <span style={{ fontSize: 20, fontWeight: 800, letterSpacing: '-0.01em' }}>Things</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: '#4a4860', lineHeight: 1.35 }}>
          {t.headline ? (
            <span className="flex min-w-0">
              <span className="truncate">{t.headline.title}</span>
              <span className="shrink-0 whitespace-pre"> {t.headline.tail}</span>
            </span>
          ) : (
            <span className="block">Nothing due soon</span>
          )}
          <span className="block">{sub}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-col items-end justify-between pl-2">
        {t.toBuy > 0 ? (
          <span style={{ fontSize: 12, fontWeight: 800, padding: '4px 9px', borderRadius: 10, background: 'var(--accent)', color: '#fff' }}>{t.toBuy} to buy</span>
        ) : (
          <span />
        )}
        {t.overdue > 0 && <span style={{ fontSize: 12, fontWeight: 700, color: '#e5484d' }}>{t.overdue} overdue</span>}
      </span>
    </button>
  )
}

function MealsTile({ tile, now, onOpen }: TileProps) {
  const meals = useData((s) => s.meals)
  const dishes = useData((s) => s.dishes)
  const line = useMemo(() => tonightLine(meals, dishes, now), [meals, dishes, now])
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={`Meals. Tonight: ${line ?? 'nothing planned'}`}
      className="tile-meals"
      style={{ borderRadius: 4, color: 'var(--tm-ink)', background: 'var(--tm-paper)', border: '3px double var(--tm-ink)' }}
    >
      <span style={{ font: "800 19px Fraunces, Georgia, serif" }}>{tile.app.name}</span>
      <span>
        <span className="block" style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.16em', color: 'var(--tm-red)' }}>TONIGHT</span>
        <span className="block" style={{ font: "700 15px Fraunces, Georgia, serif", lineHeight: 1.25, ...clamp(2), fontStyle: line ? 'normal' : 'italic', opacity: line ? 1 : 0.75 }}>
          {line ?? 'Nothing planned yet'}
        </span>
      </span>
    </TileButton>
  )
}

function OweTileView({ tile, onOpen }: TileProps) {
  const debts = useData((s) => s.debts)
  const o = useMemo(() => oweTile(debts), [debts])
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={`Owe and Owed. ${o.big} ${o.line}`}
      className="tile-owe"
      style={{
        borderRadius: 6,
        color: 'var(--to-ink)',
        backgroundColor: 'var(--to-paper)',
        backgroundImage: 'linear-gradient(transparent 21px, var(--to-rule) 22px)',
        backgroundSize: '100% 22px',
        borderLeft: '3px double var(--to-margin)',
        boxShadow: 'inset 0 0 0 1px var(--to-edge)',
      }}
    >
      <span style={{ font: "700 16px 'Courier Prime', monospace" }}>{tile.app.name}</span>
      <span>
        <span className="block" style={{ font: "700 22px 'Courier Prime', monospace", color: o.tone === 'out' ? 'var(--to-out)' : o.tone === 'in' ? 'var(--to-in)' : 'var(--to-dim)' }}>
          {o.big}
        </span>
        <span className="block" style={{ fontSize: 12, fontWeight: 600, color: 'var(--to-dim)', lineHeight: 1.3, ...clamp(2) }}>{o.line}</span>
      </span>
    </TileButton>
  )
}

function FinanceTile({ tile, onOpen }: TileProps) {
  const accounts = useData((s) => s.fin_accounts)
  const alerts = useData((s) => s.fin_alerts)
  const txns = useData((s) => s.fin_transactions)
  const seen = useData((s) => s.fin_alert_seen)
  // Finance is never in the saved copy, so until the live load lands there is nothing to show yet.
  const live = useData((s) => s.ready)
  const me = useProfile((s) => s.profileId)
  const f = useMemo(() => financeTile(accounts, alerts, txns, seen, me), [accounts, alerts, txns, seen, me])
  const line = f.alert ?? (!live ? 'Opening the vault…' : f.total ? 'No new alerts' : 'Nothing in the vault yet')
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={`Finance. ${f.total ? `Cash on hand ${f.total}. ` : ''}${f.alert ? `Newest alert: ${f.alert}` : line}`}
      className="tile-finance"
      style={{ position: 'relative', borderRadius: 0, color: 'var(--tf-ink)', background: 'var(--tf-bg)', border: '1.5px solid var(--tf-line)' }}
    >
      <svg aria-hidden width="100%" height="100%" viewBox="0 0 390 240" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <defs>
          <linearGradient id="fin-sky-tile" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="tf-sky-a" />
            <stop offset="1" className="tf-sky-b" />
          </linearGradient>
        </defs>
        <path fill="url(#fin-sky-tile)" d="M0 240V174h30V240z M30 240V148h22V240z M52 240V164h18V240z M70 240V114h26V240z M74 114L83 88L92 114z M96 240V140h20V240z M116 240V94h30V240z M121 94V82h20V94z M146 240V124h24V240z M170 240V56h50V240z M176 56V42h38V56z M182 42V30h26V42z M187 30V20h16V30z M192 20L195 -10L198 20z M220 240V108h24V240z M244 240V82h30V240z M249 82V70h20V82z M274 240V134h20V240z M294 240V102h28V240z M298 102L308 76L318 102z M322 240V144h22V240z M344 240V120h24V240z M349 120V108h14V120z M368 240V160h22V240z" />
      </svg>
      <span className="relative" style={{ font: "400 17px Limelight, Georgia, serif", letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--tf-gold)' }}>{tile.app.name}</span>
      <span className="relative block min-w-0">
        <span className="block truncate" style={{ font: "400 22px Limelight, Georgia, serif", lineHeight: 1.2 }}>{f.total ?? '—'}</span>
        <span className="block truncate" style={{ fontSize: 12, fontWeight: 700, color: f.alert ? 'var(--tf-alert)' : 'var(--tf-dim)' }}>
          {f.alert && (
            <span aria-hidden style={{ display: 'inline-block', width: 7, height: 7, margin: '0 6px 1px 1px', background: 'var(--tf-gold)', transform: 'rotate(45deg)' }} />
          )}
          {line}
        </span>
      </span>
    </TileButton>
  )
}

function WatchedTile({ tile, onOpen }: TileProps) {
  const shows = useData((s) => s.watch_shows)
  const line = useMemo(() => watchedLine(shows), [shows])
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={`Watched. ${line}`}
      style={{ borderRadius: 14, color: '#ffd36b', background: 'repeating-linear-gradient(90deg, #4a2c19 0 6px, #55331d 6px 13px)', border: '2px solid #2b180c' }}
    >
      <span style={{ font: '700 15px Inter, sans-serif', letterSpacing: '0.14em', color: '#f4e3c4', textTransform: 'uppercase' }}>{tile.app.name}</span>
      <span className="block truncate" style={{ background: '#0d1210', borderRadius: 6, padding: '5px 8px', font: '20px VT323, monospace', color: '#8dffb0' }}>{line}</span>
    </TileButton>
  )
}

function InventoryTile({ tile, now, onOpen }: TileProps) {
  const items = useData((s) => s.inventory_items)
  const line = useMemo(() => inventoryLine(items, now), [items, now])
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={`Inventory. ${line}`}
      style={{
        borderRadius: 6,
        color: '#2f2416',
        background: '#d8b27a',
        borderTop: '7px solid',
        borderImage: 'repeating-linear-gradient(-45deg, #1d1d1d 0 8px, #f3c623 8px 16px) 7',
      }}
    >
      <span style={{ font: '700 16px Oxanium, sans-serif', letterSpacing: '0.12em', textTransform: 'uppercase' }}>{tile.app.name}</span>
      <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3, ...clamp(2) }}>{line}</span>
    </TileButton>
  )
}

function EncyclopediaTile({ tile, now, onOpen }: TileProps) {
  const entries = useData((s) => s.lexicon_entries)
  const word = useMemo(() => wordTile(entries, now), [entries, now])
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={`A and J Encyclopedia. ${word ? `Word of the day: ${word.term}, ${word.definition}` : 'No words yet'}`}
      style={{ borderRadius: 4, color: '#3a2a1c', background: '#f4ead6', border: '1px solid #d9c7a3', boxShadow: 'inset 0 0 0 4px #f4ead6, inset 0 0 0 5px #cdb78f' }}
    >
      <span style={{ font: "700 14px 'EB Garamond', serif", letterSpacing: '0.04em', color: '#7a2e2e', textTransform: 'uppercase' }}>{tile.app.name}</span>
      <span style={{ font: "500 15px 'EB Garamond', serif", lineHeight: 1.25, ...clamp(2) }}>
        {word ? (
          <>
            <b>{word.term}</b> <i>{word.pos}</i> {word.definition}
          </>
        ) : (
          <i>No words yet.</i>
        )}
      </span>
    </TileButton>
  )
}

function MedSchoolTile({ tile, onOpen }: TileProps) {
  // The look only. Med School's data is out of this round's reach, so the
  // tile says what the app holds rather than reading its tables.
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={tile.app.name}
      style={{
        borderRadius: 4,
        clipPath: 'polygon(10px 0, 100% 0, 100% calc(100% - 10px), calc(100% - 10px) 100%, 0 100%, 0 10px)',
        color: '#bff6ff',
        background: 'linear-gradient(160deg, #06121e, #02060c)',
      }}
    >
      <span style={{ font: '700 15px Oxanium, sans-serif', letterSpacing: '0.06em', textTransform: 'uppercase' }}>{tile.app.name}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: '#6fd8ea', lineHeight: 1.3, ...clamp(2) }}>{tile.supported ? tile.app.blurb : 'Android only'}</span>
    </TileButton>
  )
}

function CalendarTile({ tile, onOpen }: TileProps) {
  // Discreet on purpose, and the calendar's tables never reach the home
  // screen: its name (which she may have changed) and nothing else.
  return (
    <TileButton
      tile={tile}
      onOpen={onOpen}
      label={tile.app.name}
      style={{ borderRadius: 18, color: 'var(--text)', background: 'var(--surface)', border: '1px solid var(--border-strong)' }}
    >
      <span style={{ fontSize: 17, fontWeight: 700 }}>{tile.app.name}</span>
      <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-dim)', lineHeight: 1.3, ...clamp(2) }}>{tile.supported ? tile.app.blurb : 'Android only'}</span>
    </TileButton>
  )
}

/** Any app without a tile of its own: its icon, name and one line. */
function PlainTile({ tile, onOpen }: TileProps) {
  const { app } = tile
  return (
    <TileButton tile={tile} onOpen={onOpen} label={app.name} style={{ borderRadius: 18, color: 'var(--text)', background: 'var(--surface)', border: '1px solid var(--border-strong)' }}>
      <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${app.color} 20%, transparent)`, color: app.color }}>
        {app.logo ? <app.logo size={24} /> : <Icon name={app.icon} size={19} />}
      </span>
      <span>
        <span className="block truncate" style={{ fontSize: 15, fontWeight: 700 }}>{app.name}</span>
        <span className="block truncate" style={{ fontSize: 12, color: 'var(--text-dim)' }}>{tile.supported ? app.blurb : 'Android only'}</span>
      </span>
    </TileButton>
  )
}

const TILES: Record<string, (p: TileProps) => ReactNode> = {
  meals: MealsTile,
  owe: OweTileView,
  finance: FinanceTile,
  watched: WatchedTile,
  inventory: InventoryTile,
  encyclopedia: EncyclopediaTile,
  medschool: MedSchoolTile,
  mikvah: CalendarTile,
}
