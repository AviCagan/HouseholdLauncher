import type { Dish, Meal, ShoppingItem, ThingsStock } from '@/data/types'
import { addDays, isoDate, mealsOn, weekdayOf } from './plan'
import { summariseMeal } from './nutrition'
import { alreadyListed, missingCandidates, normaliseName } from './missing'

/**
 * "This week" as a printed menu (approved Dec 14 design, Meals-Plan): tonight
 * set apart, then a line per dinner to Saturday with its price on a dotted
 * leader, and an invitation on each night still open. Pure, with the day
 * injected.
 */

export const DAY_CAPS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export interface MenuNight {
  date: string
  weekday: number
  /** The dinner that night (the last one planned if there are several), or null. */
  meal: Meal | null
  /** Everything planned that night, for when there's more than one. */
  meals: Meal[]
  /** "$9", "template", or "" when nothing is known. */
  price: string
  cost: number | null
}

const isDinner = (m: Meal) => m.occasion !== 'breakfast' && m.occasion !== 'lunch'

function night(meals: Meal[], dishes: Dish[], date: string): MenuNight {
  const on = mealsOn(meals, date)
  const dinners = on.filter(isDinner)
  const meal = dinners[dinners.length - 1] ?? on[on.length - 1] ?? null
  const cost = meal ? summariseMeal(meal, dishes).cost : null
  const price = !meal ? '' : cost !== null && cost > 0 ? `$${Math.round(cost / 100)}` : meal.template_id ? 'template' : ''
  return { date, weekday: weekdayOf(date), meal, meals: on, price, cost: cost && cost > 0 ? cost : null }
}

/** Today through Saturday — the week a Shabbat household plans in. */
export function thisWeek(meals: Meal[], dishes: Dish[], today: Date): MenuNight[] {
  const start = isoDate(today)
  const count = 7 - today.getDay()
  return Array.from({ length: count }, (_, i) => night(meals, dishes, addDays(start, i)))
}

/** The Sunday-to-Saturday after this one. */
export function nextWeek(meals: Meal[], dishes: Dish[], today: Date): MenuNight[] {
  const sunday = addDays(isoDate(today), 7 - today.getDay())
  return Array.from({ length: 7 }, (_, i) => night(meals, dishes, addDays(sunday, i)))
}

/** "5 of 7 dinners planned · about $64" */
export function weekLine(week: MenuNight[]): string {
  const planned = week.filter((n) => n.meal).length
  const cost = week.reduce((sum, n) => sum + (n.cost ?? 0), 0)
  const base = `${planned} of ${week.length} ${week.length === 1 ? 'dinner' : 'dinners'} planned`
  return cost > 0 ? `${base} · about $${Math.round(cost / 100)}` : base
}

export interface Tonight {
  meal: Meal
  /** The main dish's name, or the meal's own name when it has no dishes. */
  title: string
  /** "with roasted potatoes" — the other dishes. Null when there are none. */
  sides: string | null
  /**
   * Ingredients not already on the shopping list and not counted in the
   * house (Things' Stock). The app keeps no pantry beyond that, so anything
   * Stock doesn't track counts as missing — the sheet behind "Add to
   * Shopping" lets you untick what you have.
   */
  missing: string[]
}

const lowerFirst = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s)

export function tonight(
  week: MenuNight[],
  dishes: Dish[],
  shopping: ShoppingItem[],
  stock: Pick<ThingsStock, 'name' | 'on_hand'>[] = [],
): Tonight | null {
  const inHouse = new Set(stock.filter((s) => s.on_hand > 0).map((s) => normaliseName(s.name)))
  const meal = week[0]?.meal
  if (!meal) return null
  const inMeal = meal.courses.map((c) => dishes.find((d) => d.id === c.dish_id)).filter((d): d is Dish => !!d)
  const main = inMeal.find((d) => d.kind === 'main') ?? inMeal[0]
  const others = inMeal.filter((d) => d !== main).map((d) => lowerFirst(d.name))
  const seen = new Set<string>()
  const missing: string[] = []
  for (const line of missingCandidates([meal], dishes)) {
    const key = line.name.toLowerCase()
    if (seen.has(key) || alreadyListed(line.name, shopping) || inHouse.has(normaliseName(line.name))) continue
    seen.add(key)
    missing.push(line.name)
  }
  return {
    meal,
    title: main?.name ?? meal.name,
    sides: others.length ? `with ${others.join(', ')}` : null,
    missing,
  }
}

/** "+ Plan Wednesday"; Saturday's says "Leftovers or plan", as drawn. */
export const planPrompt = (weekday: number): string => (weekday === 6 ? '+ Leftovers or plan' : `+ Plan ${DAY_NAMES[weekday]}`)
