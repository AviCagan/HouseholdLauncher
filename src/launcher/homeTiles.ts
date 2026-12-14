import type { Chore, Debt, Dish, InventoryItem, LexiconEntry, Meal, ShoppingItem, Todo, WatchShow } from '@/data/types'
import { daysUntil, formatDeadline, isOverdue } from '@/lib/deadline'
import { isResting } from '@/lib/time'
import { formatPrice } from '@/lib/money'
import { isoDate } from '@/apps/meals/plan'
import { warranty } from '@/apps/inventory/model'
import { wordOfTheDay, POS_ABBR } from '@/apps/encyclopedia/lexicon'
import { reportedPosition } from '@/apps/watched/schedule'
export { financeTile, type FinanceTile } from '@/apps/finance/model'

/**
 * What each live tile on the home screen says, worked out from the same rows
 * the apps read. Pure and dated by an injected `now`, so every line can be
 * tested against fixed data.
 */

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** "Sunday evening" — the day and the part of it, above the name. */
export function homeGreeting(now: Date): string {
  const h = now.getHours()
  if (h < 5) return `Still up? ${DAY_NAMES[now.getDay()]} night`
  const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'
  return `${DAY_NAMES[now.getDay()]} ${part}`
}

// --- Things --------------------------------------------------------------------

export interface ThingsTile {
  /** The headline deadline: its title, and the words after it ("is due tomorrow"). */
  headline: { title: string; tail: string } | null
  todos: number
  chores: number
  toBuy: number
  overdue: number
}

/** "is due tomorrow" / "is due today" / "is due Fri" / "is due Mar 4". */
function dueTail(iso: string, now: Date): string {
  const label = formatDeadline(iso, now)
  return /^[A-Z][a-z]{2}( \d+)?$/.test(label) && !['Today', 'Tomorrow'].includes(label)
    ? `is due ${label}`
    : `is due ${label.toLowerCase()}`
}

export function thingsTile(todos: Todo[], chores: Chore[], shopping: ShoppingItem[], now: Date): ThingsTile {
  const open = todos.filter((t) => !t.is_done)
  const dated = open.filter((t) => t.due_at).sort((a, b) => a.due_at!.localeCompare(b.due_at!))
  const overdue = dated.filter((t) => isOverdue(t.due_at!, now))
  const upcoming = dated.find((t) => !isOverdue(t.due_at!, now))
  let headline: ThingsTile['headline'] = null
  if (upcoming) headline = { title: upcoming.title, tail: dueTail(upcoming.due_at!, now) }
  else if (overdue.length) {
    const last = overdue[overdue.length - 1]
    const days = -daysUntil(last.due_at!, now)
    headline = { title: last.title, tail: days <= 1 ? 'was due yesterday' : `is ${days} days late` }
  }
  return {
    headline,
    todos: open.length,
    chores: chores.filter((c) => !c.is_done && !isResting(c, now.getTime())).length,
    toBuy: shopping.filter((i) => !i.is_done).length,
    overdue: overdue.length,
  }
}

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

// --- Meals ---------------------------------------------------------------------

/** Tonight's dinner as the menu would print it: "Lemon chicken, roasted potatoes". */
export function tonightLine(meals: Meal[], dishes: Dish[], now: Date): string | null {
  const today = isoDate(now)
  const tonight = meals
    .filter((m) => m.planned_for === today)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
  if (tonight.length === 0) return null
  const meal = tonight.find((m) => m.occasion !== 'breakfast' && m.occasion !== 'lunch') ?? tonight[tonight.length - 1]
  const names = meal.courses
    .map((c) => dishes.find((d) => d.id === c.dish_id)?.name)
    .filter((n): n is string => !!n)
  if (names.length === 0) return meal.name
  return names.map((n, i) => (i > 0 && /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n)).join(', ')
}

// --- Owe -------------------------------------------------------------------------

export interface OweTile {
  big: string
  tone: 'in' | 'out' | 'none'
  line: string
}

export function oweTile(debts: Debt[]): OweTile {
  let inbound = 0
  let outbound = 0
  for (const d of debts) {
    if (d.is_paid) continue
    if (d.direction === 'owed_to_us') inbound += d.amount_cents
    else outbound += d.amount_cents
  }
  const money = (c: number) => formatPrice(c) || '$0'
  const full = (c: number) => `$${(c / 100).toFixed(2)}`
  if (inbound > 0) return { big: full(inbound), tone: 'in', line: outbound > 0 ? `owed to you · you owe ${money(outbound)}` : 'owed to you' }
  if (outbound > 0) return { big: full(outbound), tone: 'out', line: 'you owe · nobody owes you' }
  return { big: '$0.00', tone: 'none', line: 'all square' }
}

// --- Watched ---------------------------------------------------------------------

/** "ON NOW: S2 E4" — the next episode of the show being watched. */
export function watchedLine(shows: WatchShow[]): string {
  const watching = shows
    .filter((s) => s.stage === 'watching')
    .sort((a, b) => (b.progress_at ?? '').localeCompare(a.progress_at ?? ''))
  for (const show of watching) {
    const pos = reportedPosition(show)
    if (!pos) continue
    const inSeason = show.episodes.filter((e) => e[0] === pos.season).length
    const next = Math.min(pos.done + 1, Math.max(inSeason, 1))
    return `ON NOW: S${pos.season} E${next}`
  }
  if (shows.some((s) => s.stage === 'lineup')) return 'UP NEXT SOON'
  return 'NOTHING ON'
}

// --- Inventory -----------------------------------------------------------------

export function inventoryLine(items: InventoryItem[], now: Date): string {
  const soon = items
    .map((item) => ({ item, w: warranty(item, now) }))
    .filter(({ w }) => w.state === 'soon')
    .sort((a, b) => (a.item.warranty_until ?? '').localeCompare(b.item.warranty_until ?? ''))[0]
  if (soon) {
    const days = daysUntil(`${soon.item.warranty_until}T12:00:00`, now)
    const when =
      days <= 0 ? 'today' : days === 1 ? 'tomorrow' : days < 14 ? `in ${days} days` : `in ${Math.round(days / 7)} weeks`
    return `${soon.item.name} warranty ends ${when}`
  }
  if (items.length === 0) return 'Nothing on the shelf yet'
  return `${plural(items.length, 'thing')} on the shelf`
}

// --- Encyclopedia ------------------------------------------------------------------

export function wordTile(entries: LexiconEntry[], now: Date): { term: string; pos: string; definition: string } | null {
  const word = wordOfTheDay(entries, now)
  if (!word) return null
  return { term: word.term, pos: POS_ABBR[word.part_of_speech], definition: word.definition }
}
