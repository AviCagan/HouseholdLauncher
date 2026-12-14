import { useMemo, useState } from 'react'
import { useData } from '@/store/useData'
import { useNow } from '@/lib/ticker'
import { fire } from '@/lib/haptics'
import type { PlanDay } from './plan'
import { MissingSheet } from './MissingSheet'
import { CalendarSheet } from './PlepTab'
import { useDayPlanner } from './dayPlanner'
import { useMealsUI } from './store'
import { DAY_CAPS, DAY_NAMES, nextWeek, planPrompt, thisWeek, tonight, type MenuNight } from './week'

/**
 * "This week" (approved Dec 14 design, Meals-Plan, edited by hand by the owner):
 * a menu card. Tonight set apart in a box — the dish, what's with it, and
 * what's missing with a button to send it to Shopping — then DINNERS, a line
 * per night to Saturday with its price on a dotted leader, and an invitation
 * on each night still open. Next week follows below the fold, and the board's
 * two errands (shop the week, Google Calendar) close the page.
 */

const SHORT_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The planner's sheet wants a PlanDay; a menu night carries what it needs. */
function asPlanDay(n: MenuNight, index: number): PlanDay {
  const d = new Date(`${n.date}T12:00:00`)
  return {
    date: n.date,
    label: index === 0 ? 'Today' : index === 1 ? 'Tomorrow' : DAY_NAMES[n.weekday].slice(0, 3),
    short: `${d.getDate()} ${SHORT_MONTH[d.getMonth()]}`,
    weekday: n.weekday,
    shabbat: n.weekday === 5 ? 'dinner' : n.weekday === 6 ? 'lunch' : null,
    meals: n.meals,
  }
}

export function WeekTab() {
  const meals = useData((s) => s.meals)
  const dishes = useData((s) => s.dishes)
  const shopping = useData((s) => s.shopping_items)
  const stock = useData((s) => s.things_stock)
  const household = useData((s) => s.household_settings)[0]
  const openSheet = useMealsUI((s) => s.openSheet)
  const { setPlanning, sheet: planSheet } = useDayPlanner()
  const [shop, setShop] = useState<'tonight' | 'week' | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const day = new Date(useNow()).toDateString()
  const today = useMemo(() => new Date(day), [day])

  const week = useMemo(() => thisWeek(meals, dishes, today), [meals, dishes, today])
  const later = useMemo(() => nextWeek(meals, dishes, today), [meals, dishes, today])
  const t = useMemo(() => tonight(week, dishes, shopping, stock), [week, dishes, shopping, stock])
  const onBoard = useMemo(() => [...week, ...later].flatMap((n) => n.meals), [week, later])

  const plan = (n: MenuNight, i: number) => {
    fire('tap')
    setPlanning(asPlanDay(n, i))
  }

  return (
    <div className="flex flex-col" style={{ gap: 10, paddingBottom: 'calc(var(--safe-bottom) + 110px)' }}>
      {/* Tonight */}
      <div style={{ background: 'var(--mm-card)', border: '1px solid var(--mm-ink)', padding: '14px 16px 12px' }}>
        <div className="flex items-center justify-between">
          <span className="mm-caps" style={{ color: 'var(--mm-red)', letterSpacing: '0.16em' }}>
            TONIGHT · {DAY_NAMES[today.getDay()].toUpperCase()}
          </span>
          {t && <span className="mm-sub">for {t.meal.people}</span>}
        </div>
        <div className="text-center" style={{ marginTop: 14 }}>
          <div aria-hidden className="flex items-center justify-center" style={{ gap: 8, marginBottom: 10 }}>
            <span style={{ width: 44, height: 1, background: 'var(--mm-ink)' }} />
            <span style={{ width: 6, height: 6, transform: 'rotate(45deg)', background: 'var(--mm-red)' }} />
            <span style={{ width: 44, height: 1, background: 'var(--mm-ink)' }} />
          </div>
          {t ? (
            <button type="button" className="w-full" onClick={() => openSheet({ kind: 'meal', meal: t.meal })}>
              <div className="mm-serif" style={{ fontWeight: 800, fontSize: 26, lineHeight: 1.15 }}>{t.title}</div>
              {t.sides && <div className="mm-sub" style={{ marginTop: 2, fontSize: 15 }}>{t.sides}</div>}
            </button>
          ) : (
            <button type="button" className="mm-plan w-full" onClick={() => plan(week[0], 0)} style={{ textAlign: 'center' }}>
              Nothing yet — plan tonight
            </button>
          )}
        </div>
        {t && (
          <div className="flex items-center" style={{ marginTop: 14, gap: 10, padding: '10px 0 0', borderTop: '1px dashed var(--mm-rule)' }}>
            <div className="min-w-0 flex-1" style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>
              {t.missing.length === 0
                ? 'Everything is on the list or in the house'
                : `Missing ${t.missing.length}: ${t.missing.map((m) => m.toLowerCase()).join(', ')}`}
            </div>
            {t.missing.length > 0 && (
              <button type="button" className="mm-solid shrink-0" onClick={() => setShop('tonight')}>
                Add to Shopping
              </button>
            )}
          </div>
        )}
      </div>

      <Divider label="DINNERS" />
      <div>
        {week.slice(1).map((n, i) => (
          <Night key={n.date} night={n} onOpen={(m) => openSheet({ kind: 'meal', meal: m })} onPlan={() => plan(n, i + 1)} />
        ))}
        {week.length === 1 && <p className="mm-sub text-center">Tonight is the last night of the week.</p>}
      </div>

      <Divider label="NEXT WEEK" />
      <div>
        {later.map((n) => (
          <Night key={n.date} night={n} onOpen={(m) => openSheet({ kind: 'meal', meal: m })} onPlan={() => plan(n, 2)} />
        ))}
      </div>

      <div className="grid grid-cols-2" style={{ gap: 8, marginTop: 6 }}>
        <button type="button" className="mm-outline" onClick={() => setShop('week')}>
          Shop the two weeks
        </button>
        <button type="button" className="mm-outline" onClick={() => setCalendarOpen(true)}>
          {household?.calendar_token ? 'Calendar feed is on' : 'Google Calendar'}
        </button>
      </div>

      {planSheet}
      <MissingSheet open={shop !== null} meals={shop === 'tonight' && t ? [t.meal] : onBoard} onClose={() => setShop(null)} />
      <CalendarSheet open={calendarOpen} onClose={() => setCalendarOpen(false)} household={household} />
    </div>
  )
}

function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center" style={{ marginTop: 8, gap: 10 }}>
      <span aria-hidden style={{ flex: 1, height: 1, background: 'var(--mm-ink)' }} />
      <span className="mm-caps" style={{ letterSpacing: '0.2em', color: 'var(--mm-ink)' }}>{label}</span>
      <span aria-hidden style={{ flex: 1, height: 1, background: 'var(--mm-ink)' }} />
    </div>
  )
}

function Night({ night, onOpen, onPlan }: { night: MenuNight; onOpen: (m: NonNullable<MenuNight['meal']>) => void; onPlan: () => void }) {
  const day = (
    <span className="mm-caps shrink-0" style={{ width: 34, letterSpacing: '0.12em', color: night.weekday === 5 ? 'var(--mm-red)' : 'var(--mm-day)' }}>
      {DAY_CAPS[night.weekday]}
    </span>
  )
  if (!night.meal) {
    return (
      <div className="flex items-center" style={{ gap: 8, height: 52, padding: '0 4px' }}>
        {day}
        <button type="button" className="mm-plan flex-1" onClick={onPlan}>
          {planPrompt(night.weekday)}
        </button>
      </div>
    )
  }
  const meal = night.meal
  const name = night.meals.length > 1 ? night.meals.map((m) => m.name).join(' + ') : meal.name
  return (
    <button type="button" className="flex w-full items-center text-left" style={{ gap: 8, height: 52, padding: '0 4px' }} onClick={() => onOpen(meal)}>
      {day}
      <span className="mm-serif min-w-0 truncate" style={{ fontWeight: 700, fontSize: 17 }}>{name}</span>
      <span aria-hidden style={{ flex: 1, minWidth: 12, height: 0, borderBottom: '2px dotted var(--mm-rule)', transform: 'translateY(5px)' }} />
      <span className="mm-serif shrink-0" style={{ fontWeight: 700, fontSize: 15 }}>{night.price}</span>
    </button>
  )
}
