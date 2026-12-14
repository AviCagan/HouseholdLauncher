import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { KeepTabs } from '@/components/shell/KeepAlive'
import { useNow } from '@/lib/ticker'
import { useData } from '@/store/useData'
import { useLauncher } from '@/store/useLauncher'
import { fire } from '@/lib/haptics'
import { useDesktop } from '@/lib/useDesktop'
import { Confetti } from './doodles'
import { DishesTab } from './DishesTab'
import { DishSheet } from './DishSheet'
import { ImportSheet } from './ImportSheet'
import { MealSheet } from './MealSheet'
import { MealsTab } from './MealsTab'
import { PlepTab } from './PlepTab'
import { WeekTab } from './WeekTab'
import { thisWeek, weekLine } from './week'
import { ShelfSheet } from './ShelfSheet'
import { shelved } from './shelf'
import { TemplateSheet, TemplatesTab } from './TemplatesTab'
import { useMealsUI, type MealsTab as TabKey } from './store'
import { useReduceMotion } from './ui'
import './meals.css'
import { useNanoScreen } from '@/launcher/nano/context'

/**
 * Meals.
 *
 * Four tabs — the dishes you know how to make, the meals you've put them
 * into, the templates that give a meal its shape, and the planner ("Plep":
 * plan and prep) — under one bouncy header and a tomato-red button that does
 * all the adding.
 *
 * Everything visual about this app is scoped by the `.meals` class on the
 * root; see meals.css for what that buys and why.
 */

/* The approved Dec 14 menu's sections, in its order. "This week" is the
   planner (the laptop still gets the two-week board under it). */
const TABS: { key: TabKey; label: string; title: string }[] = [
  { key: 'plan', label: 'This week', title: 'This week' },
  { key: 'dishes', label: 'Dishes', title: 'Dishes' },
  { key: 'meals', label: 'Meals', title: 'Meals' },
  { key: 'templates', label: 'Templates', title: 'Templates' },
]

type AddKind = 'dish' | 'import' | 'meal' | 'template'

/** What the add button offers — fanned out of the tomato on a phone, laid along the header on a laptop. */
const ADD_OPTIONS: { key: AddKind | 'shelf'; label: string; emoji: string; tone: string }[] = [
  // The saved-recipes shelf used to be a star in the header; the menu's
  // header has no room for it, so it's the first thing the + offers.
  { key: 'shelf', label: 'Want to try', emoji: '⭐', tone: 'var(--m-butter)' },
  { key: 'meal', label: 'Plan a meal', emoji: '🍽️', tone: 'var(--m-butter)' },
  { key: 'import', label: 'Import a recipe', emoji: '🔗', tone: 'var(--m-sky)' },
  { key: 'dish', label: 'Add a dish', emoji: '🥘', tone: 'var(--m-mint)' },
]

export function MealsApp() {
  const tab = useMealsUI((s) => s.tab)
  const setTab = useMealsUI((s) => s.setTab)
  useNanoScreen(tab)
  const sheet = useMealsUI((s) => s.sheet)
  const openSheet = useMealsUI((s) => s.openSheet)
  const closeSheet = useMealsUI((s) => s.closeSheet)
  const burst = useMealsUI((s) => s.burst)
  const goHome = useLauncher((s) => s.goHome)
  const consumeDeepLink = useLauncher((s) => s.consumeDeepLink)
  const dishes = useData((s) => s.dishes)
  const meals = useData((s) => s.meals)
  const [fab, setFab] = useState(false)
  const onShelf = shelved(dishes).length
  const desktop = useDesktop()

  function pick(kind: AddKind | 'shelf') {
    setFab(false)
    if (kind === 'shelf') openSheet({ kind: 'shelf' })
    if (kind === 'dish') openSheet({ kind: 'dish', dish: null })
    if (kind === 'import') openSheet({ kind: 'import' })
    if (kind === 'meal') openSheet({ kind: 'meal', meal: null })
    if (kind === 'template') openSheet({ kind: 'template', template: null })
  }

  /*
    Honour a notification tap: {tab, id}. The dish or meal is opened only if
    it is actually loaded — a notification for something since deleted lands
    on the right tab and nothing more.
  */
  useEffect(() => {
    const link = consumeDeepLink()
    if (!link) return
    const wanted = link.tab
    if (wanted === 'dishes' || wanted === 'meals' || wanted === 'templates' || wanted === 'plan') setTab(wanted)
    if (wanted === 'shelf') openSheet({ kind: 'shelf' })
    const id = typeof link.id === 'string' ? link.id : null
    if (!id) return
    const dish = dishes.find((d) => d.id === id)
    if (dish) openSheet({ kind: 'dish', dish })
    const meal = meals.find((m) => m.id === id)
    if (meal) openSheet({ kind: 'meal', meal })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [consumeDeepLink])

  const day = new Date(useNow()).toDateString()
  const weekSummary = useMemo(() => weekLine(thisWeek(meals, dishes, new Date(day))), [meals, dishes, day])
  const current = TABS.find((t) => t.key === tab) ?? TABS[0]
  const subtitle =
    tab === 'plan'
      ? weekSummary
      : `${dishes.length - onShelf} ${dishes.length - onShelf === 1 ? 'dish' : 'dishes'} · ${meals.length} ${meals.length === 1 ? 'meal' : 'meals'}${onShelf ? ` · ${onShelf} to try` : ''}`

  /*
    The approved Dec 14 look: a printed menu. Cream card, a double rule
    around the page, the section's name set in Fraunces with a line under it
    in italic, and the sections as small capitals between two rules. The
    paper is fixed, light in a dark room too, like the menu on the home tile.
  */
  return (
    <div className="meals meals-menu relative flex h-full flex-col">
      <div aria-hidden className="pointer-events-none absolute z-30" style={{ inset: 7, border: '3px double var(--mm-ink)' }} />
      <header className="relative shrink-0" style={{ padding: 'max(var(--safe-top), 14px) 16px 0' }}>
        {!desktop && (
          <button
            type="button"
            onClick={() => {
              fire('tap')
              goHome()
            }}
            aria-label="Back to home"
            className="grid place-items-center"
            style={{ position: 'absolute', left: 16, top: 'max(calc(var(--safe-top) + 2px), 16px)', width: 44, height: 44, borderRadius: 22, border: '1px solid var(--mm-ink)', background: 'var(--mm-paper)', color: 'var(--mm-ink)', zIndex: 31 }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
        )}
        <div className="text-center" style={{ padding: '0 52px' }}>
          <h1 className="mm-serif" style={{ margin: 0, fontWeight: 800, fontSize: 30, lineHeight: 1.05, letterSpacing: '-0.01em' }}>
            {current.title}
          </h1>
          <div className="mm-sub truncate" style={{ marginTop: 3 }}>{subtitle}</div>
        </div>
        <nav
          aria-label="Meals sections"
          className="flex lg:mx-auto lg:max-w-[640px]"
          style={{ marginTop: 12, padding: '4px 0', borderTop: '1px solid var(--mm-ink)', borderBottom: '1px solid var(--mm-ink)' }}
        >
          {TABS.map((t) => {
            const active = t.key === tab
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  if (active) return
                  fire('snap')
                  setTab(t.key)
                }}
                aria-current={active ? 'page' : undefined}
                className="mm-caps grid flex-1 place-items-center"
                style={{
                  height: 38,
                  borderRadius: 2,
                  letterSpacing: '0.1em',
                  background: active ? 'var(--mm-ink)' : 'transparent',
                  color: active ? 'var(--mm-paper)' : 'var(--mm-dim)',
                }}
              >
                {t.label}
              </button>
            )
          })}
        </nav>
        {/* Laptop: the + button's choices laid out under the sections. */}
        {desktop && (
          <div className="mx-auto mt-3 flex max-w-[640px] flex-wrap justify-center gap-2">
            {ADD_OPTIONS.map((o) => (
              <button key={o.key} type="button" className="mm-outline" onClick={() => pick(o.key)}>
                {o.emoji} {o.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <KeepTabs
        active={tab}
        className="relative min-h-0 flex-1"
        paneClassName="absolute inset-0 scroll-y px-4 pt-[14px] lg:px-8"
        render={(key) => (
          <div className="lg:mx-auto lg:max-w-[1320px]" style={key === 'plan' && !desktop ? undefined : { paddingBottom: 'calc(var(--safe-bottom) + 110px)' }}>
            {key === 'plan' ? desktop ? <PlepTab /> : <WeekTab /> : key === 'dishes' ? <DishesTab /> : key === 'meals' ? <MealsTab /> : <TemplatesTab />}
          </div>
        )}
      />

      {!desktop && <Fab open={fab} onToggle={() => setFab((v) => !v)} onPick={pick} />}

      <DishSheet
        open={sheet?.kind === 'dish'}
        dish={sheet?.kind === 'dish' ? sheet.dish : null}
        draft={sheet?.kind === 'dish' ? sheet.draft : undefined}
        note={sheet?.kind === 'dish' ? sheet.note : undefined}
        onClose={closeSheet}
      />
      <MealSheet
        open={sheet?.kind === 'meal'}
        meal={sheet?.kind === 'meal' ? sheet.meal : null}
        template={sheet?.kind === 'meal' ? sheet.template : null}
        date={sheet?.kind === 'meal' ? sheet.date ?? null : null}
        onClose={closeSheet}
      />
      <TemplateSheet open={sheet?.kind === 'template'} template={sheet?.kind === 'template' ? sheet.template : null} onClose={closeSheet} />
      <ImportSheet open={sheet?.kind === 'import'} onClose={closeSheet} />
      <ShelfSheet open={sheet?.kind === 'shelf'} onClose={closeSheet} />
      <Confetti burst={burst} />
    </div>
  )
}

/**
 * The add button: a tomato that bobs, and fans out into what you can add.
 *
 * The fan is three labelled buttons rather than icons alone; on a phone the
 * difference between "add a dish" and "plan a meal" has to be readable at a
 * glance, and an icon for either is a guess.
 */
function Fab({ open, onToggle, onPick }: { open: boolean; onToggle: () => void; onPick: (k: AddKind | 'shelf') => void }) {
  const reduce = useReduceMotion()
  const options = ADD_OPTIONS
  // The menu's brick-red button (approved Dec 14), fanning out into what you
  // can add as small menu cards.
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-40 flex flex-col items-end gap-2" style={{ padding: '0 18px calc(var(--safe-bottom) + 22px)' }}>
      <AnimatePresence>
        {open && (
          <>
            <motion.div
              key="scrim"
              className="pointer-events-auto fixed inset-0 -z-10"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={onToggle}
              style={{ background: 'rgb(59 36 24 / 0.3)' }}
            />
            {options.map((o, i) => (
              <motion.button
                key={o.key}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.16, delay: reduce ? 0 : (options.length - 1 - i) * 0.03 }}
                onClick={() => {
                  fire('snap')
                  onPick(o.key)
                }}
                className="mm-outline pointer-events-auto flex items-center gap-2"
                style={{ height: 44, fontSize: 12 }}
              >
                <span className="text-[16px]" style={{ letterSpacing: 0 }}>{o.emoji}</span>
                {o.label}
              </motion.button>
            ))}
          </>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => {
          fire(open ? 'toggleOff' : 'toggleOn')
          onToggle()
        }}
        aria-label={open ? 'Close' : 'Add a dish or meal'}
        aria-expanded={open}
        className="pointer-events-auto grid place-items-center"
        style={{
          width: 62,
          height: 62,
          borderRadius: 31,
          border: 0,
          background: 'var(--mm-red)',
          color: 'var(--mm-paper)',
          boxShadow: '0 4px 12px rgba(59,36,24,0.3)',
          transform: open ? 'rotate(45deg)' : 'none',
          transition: 'transform 160ms ease',
        }}
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  )
}
