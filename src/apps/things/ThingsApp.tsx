import { useEffect, useState, type CSSProperties } from 'react'
import { motion } from 'motion/react'
import { QuickAdd } from '@/components/shell/QuickAdd'
import { KeepTabs } from '@/components/shell/KeepAlive'
import { useShown } from '@/components/shell/shown'
import { parseQuickAdd } from '@/launcher/quickAdd'
import { normalizeUrgency } from '@/data/types'
import { ThingsDock } from './ThingsDock'
import { TodosTab } from './features/todos/TodosTab'
import { ChoresTab } from './features/chores/ChoresTab'
import { ChoreAddBar } from './features/chores/ChoreAddBar'
import { ShoppingTab } from './features/shopping/ShoppingTab'
import { ShoppingAddBar } from './features/shopping/ShoppingAddBar'
import { WishlistTab } from './features/wishlist/WishlistTab'
import { WishAddBar } from './features/wishlist/WishAddBar'
import { ItemEditSheet } from './features/items/ItemEditSheet'
import { ActivityBell, ActivitySheet } from './features/activity/ActivityBell'
import { DeadlinePromptHost } from './features/todos/DeadlinePrompt'
import { Tour, tourSeen } from '@/components/shell/Tour'
import { SettingsSheet } from './features/settings/SettingsSheet'
import { ThingsGear } from './features/settings/ThingsGear'
import { Icon, type IconName } from '@/components/primitives/Icon'
import { fire } from '@/lib/haptics'
import { dataActions } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import { TABS, useUI } from '@/store/useUI'
import { useLauncher } from '@/store/useLauncher'
import { useDesktop } from '@/lib/useDesktop'
import type { TabKey, Urgency } from '@/data/types'
import './things.css'
import { useNanoScreen } from '@/launcher/nano/context'

/**
 * Things, as a launcher app.
 *
 * This is the screen that used to be the whole of App.tsx. Everything it lost
 * belonged to the shell rather than to Things: booting, unlocking, choosing
 * who you are, how the whole thing looks and feels, and whether this phone
 * gets notified — all of which the launcher owns and every app shares. What is
 * left is the four tabs, the things that hang off them, and the settings that
 * only mean anything inside Things.
 *
 * The look — graph paper, ink outlines, label tape — is scoped by the
 * `things` class on the root; see things.css for how it is done.
 *
 * On a phone (approved Dec 14 design) each tab draws its own header buttons,
 * and the bottom is one floating card: the add row for the tab you're on over
 * the tab row, with the way home at its left. Tabs are kept alive once
 * visited (KeepTabs), so switching is a reveal, not a rebuild.
 */
export function ThingsApp() {
  const profileId = useProfile((s) => s.profileId)
  const tab = useUI((s) => s.tab)
  const setTab = useUI((s) => s.setTab)
  useNanoScreen(tab)
  const consumeDeepLink = useLauncher((s) => s.consumeDeepLink)
  const desktop = useDesktop()
  const shown = useShown()

  // The to-do just added, awaiting an optional deadline. Ignoring the prompt is
  // a valid answer, so this clears itself rather than blocking anything.
  const [pendingDeadline, setPendingDeadline] = useState<{ id: string; title: string } | null>(null)

  /*
    Honour a notification tap.

    The launcher hands over whatever `deep_link` the notification carried and
    takes no view on its contents — the shape is this app's business, so the
    interpretation lives here. Anything unrecognised is dropped rather than
    guessed at, so an entry written by an older build can't land the app on a
    tab that no longer exists.
  */
  useEffect(() => {
    const link = consumeDeepLink()
    const wanted = link?.tab
    const valid: TabKey[] = ['todos', 'chores', 'shopping', 'wishlist']
    if (typeof wanted === 'string' && valid.includes(wanted as TabKey)) {
      setTab(wanted as TabKey)
    }
  }, [consumeDeepLink, setTab])

  // The walkthrough, once per person per device — and only once Things is
  // actually on screen (it may have been built ahead of time, hidden).
  useEffect(() => {
    if (!shown || !profileId || tourSeen(profileId)) return
    // One frame of the app first — opening straight onto a dimmed overlay
    // reads as a loading screen rather than a welcome.
    const timer = setTimeout(() => useUI.getState().startTour(), 450)
    return () => clearTimeout(timer)
  }, [profileId, shown])

  /*
    The add bar for the tab you're on.

    On a phone it floats above the dock, in thumb reach. On a laptop it sits
    under the tab strip at the top, where "type, Enter, type, Enter" belongs,
    and the panels that hang off it — store, recurrence, price — open
    downwards instead of up (the `lg:flex-col-reverse` on each bar).
  */
  /*
    All four stay mounted and only the current one shows, so a half-typed
    item survives a trip to another tab and back.
  */
  const addBar = (
    <>
      <div className="flex flex-col gap-2 lg:flex-col-reverse" hidden={tab !== 'todos'}>
          <DeadlinePromptHost
            pending={pendingDeadline}
            onDone={() => setPendingDeadline(null)}
          />
          <QuickAdd
            placeholder="Add a to-do… try “dentist friday”"
            onSubmit={async (text, urgency) => {
              // "dentist friday" → "Dentist", due Friday; "urgent" or "asap"
              // in the words makes it urgent whatever the dot says. Same
              // matcher as the home screen's line.
              const q = parseQuickAdd(text)
              const parsed = q?.kind === 'todos' ? q : null
              const title = parsed ? parsed.title : text
              const level: Urgency = parsed && normalizeUrgency(parsed.urgency) === 2 ? 2 : urgency
              const id = await dataActions.addTodo(title, level, profileId, parsed?.dueAt ?? null)
              if (id && !parsed?.dueAt) setPendingDeadline({ id, title })
            }}
          />
      </div>
      <div hidden={tab !== 'chores'}>
        <ChoreAddBar />
      </div>
      <div hidden={tab !== 'shopping'}>
        <ShoppingAddBar />
      </div>
      <div hidden={tab !== 'wishlist'}>
        <WishAddBar />
      </div>
    </>
  )

  /* Two buttons, which is exactly what Screen's `pr-[104px]` reserves on a
     phone. The gear is back after a spell in launcher settings: what it
     opens is now genuinely Things' own — home address, calendar sync, voice
     links, which lists get cleared — while everything that was shared
     (theme, accent, vibration) moved out to the launcher, where changing it
     visibly affects every app. Settings you reach by opening one app should
     only change that app. */
  const rail = (
    <>
      <button
        onClick={() => {
          fire('tap')
          useUI.getState().openSheet({ kind: 'settings' })
        }}
        aria-label="Things settings"
        className="rail-btn grid h-9 w-9 place-items-center rounded-full"
        style={{
          background: 'var(--surface)',
          border: 'var(--card-border)',
          color: 'var(--text-dim)',
        }}
      >
        <Icon name="settings" size={17} />
      </button>
      <ActivityBell />
    </>
  )

  return (
    <div
      className="things relative flex h-full flex-col overflow-hidden"
      // Each tab's header leaves the right-hand corner to the one gear (phone only).
      style={{ '--screen-head-reserve': desktop ? '0px' : '48px' } as CSSProperties}
    >
      {/* Laptop: the dock's four tabs become a strip along the top, with
          the rail beside them and the add bar underneath — one place to
          look, nothing floating over the list. */}
      {desktop && (
        <div className="shrink-0 px-6 pt-4">
          <div className="flex items-center gap-3">
            <nav
              aria-label="Sections"
              className="flex gap-1 rounded-full p-1"
              style={{ background: 'var(--surface)', border: 'var(--card-border)', boxShadow: 'var(--card-shadow)' }}
            >
              {TABS.map((t) => {
                const active = t.key === tab
                return (
                  <button
                    key={t.key}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => {
                      if (active) return
                      fire('snap')
                      setTab(t.key)
                    }}
                    className="relative flex items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-bold"
                    style={{ color: active ? '#fff' : 'var(--text-dim)' }}
                  >
                    {active && (
                      <motion.span
                        layoutId="things-strip"
                        transition={{ type: 'spring', stiffness: 480, damping: 38 }}
                        className="dock-pill absolute inset-0 rounded-full"
                        style={{ background: 'var(--accent)' }}
                      />
                    )}
                    <span className="relative">
                      <Icon name={t.icon as IconName} size={16} strokeWidth={active ? 2.6 : 2.2} />
                    </span>
                    <span className="relative">{t.label}</span>
                  </button>
                )
              })}
            </nav>
            <div className="ml-auto flex items-center gap-2">{rail}</div>
          </div>
          <div className="max-w-[760px] pt-3">{addBar}</div>
        </div>
      )}

      {/* Phone: one gear, top right, the same on every list. */}
      {!desktop && <ThingsGear />}

      <div className="relative min-h-0 flex-1">
        <KeepTabs
          active={tab}
          render={(key) =>
            key === 'todos' ? <TodosTab /> : key === 'chores' ? <ChoresTab /> : key === 'shopping' ? <ShoppingTab /> : <WishlistTab />
          }
          className="relative h-full"
        />
      </div>

      {/* The bottom card: this tab's add row over the tab row. */}
      {!desktop && (
        <div
          className="t-bottom pointer-events-auto absolute z-50"
          style={{ left: 12, right: 12, bottom: 'calc(var(--safe-bottom) + 14px)' }}
        >
          {addBar}
          <ThingsDock />
        </div>
      )}

      <ItemEditSheet />
      {/* Mounted here, not inside the header rail: the rail is an absolutely
          positioned z-40 element, which establishes a stacking context that
          would pin this sheet below the quick-add bar and the dock. */}
      <ActivitySheet />
      {/* Mounted alongside the app's other sheets rather than in the launcher's
          settings sheet, where it used to live: it belongs to Things now, and
          nesting it inside another sheet is what pinned it below the dock. */}
      <SettingsSheet />
      <Tour />
    </div>
  )
}
