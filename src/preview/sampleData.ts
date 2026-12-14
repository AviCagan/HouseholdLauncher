import type { TableMap, TableName } from '@/data/adapter'
import type {
  AppAccess,
  AppNotification,
  Chore,
  Debt,
  Dish,
  InventoryItem,
  LexiconEntry,
  Meal,
  MkEventRow,
  MkSettingsRow,
  MkShared,
  ShoppingItem,
  Store,
  Todo,
  WatchShow,
  WishlistItem,
} from '@/data/types'

/**
 * Made-up rows for the preview build and the speed harness.
 *
 * Nothing here is anyone's data: every name, amount, store, show and date is
 * invented, and the dates are laid out relative to `now` so the screens look
 * the same whichever day the preview is opened. The two profile ids are the
 * local seed's fixed ids (see SEED_PROFILES in store/useProfile.ts), so claims
 * and grants line up with the profiles the local adapter creates on its own.
 *
 * Kept free of app imports on purpose: the harness loads it under vite-node,
 * and the preview build loads it only when VITE_SAMPLE_DATA is set, so it must
 * never pull an app's screens in behind it.
 */

export const SAMPLE_ME = '11111111-1111-4111-8111-111111111111'
export const SAMPLE_PARTNER = '22222222-2222-4222-8222-222222222222'

type Db = Partial<{ [K in TableName]: TableMap[K][] }>

const DAY = 86_400_000

/** A stable, obviously fake uuid per sample row. */
const uid = (n: number) => `5a3e0000-0000-4000-8000-${String(n).padStart(12, '0')}`

function isoDay(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

/** Local midnight of `now` shifted by `days`, then set to hh:mm. */
function at(now: Date, days: number, hh = 12, mm = 0): Date {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + days)
  d.setHours(hh, mm, 0, 0)
  return d
}

/**
 * A wall-clock time in a named zone, as an instant. The calendar's sample
 * events are placed in its sample city's time, not the viewer's.
 */
export function zoned(day: string, hh: number, mm: number, tz: string): number {
  const guess = Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), hh, mm)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(guess))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  const shown = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'))
  return guess - (shown - guess)
}

const base = (now: Date, n: number) => {
  const iso = new Date(now.getTime() - (40 - (n % 30)) * DAY).toISOString()
  return { id: uid(n), created_at: iso, updated_at: iso }
}

export function buildSampleDb(now: Date = new Date()): Db {
  const stamp = now.toISOString()
  let n = 0
  const next = () => ++n

  const todo = (title: string, urgency: 0 | 1 | 2, due: Date | null, claimed: string | null, done = false): Todo => ({
    ...base(now, next()),
    title,
    urgency,
    claimed_by: claimed,
    created_by: SAMPLE_ME,
    updated_by: null,
    sort_order: n,
    notes: null,
    is_done: done,
    completed_by: done ? SAMPLE_ME : null,
    completed_at: done ? at(now, 0, 8, 30).toISOString() : null,
    due_at: due ? due.toISOString() : null,
  })

  const todos: Todo[] = [
    todo('Renew car registration', 2, at(now, -2, 23, 59), SAMPLE_ME),
    todo('Call the plumber about the drain', 1, at(now, 1, 10, 0), null),
    todo('Return the library books', 1, at(now, 3, 23, 59), SAMPLE_PARTNER),
    todo('Fix the wobbly chair leg', 0, null, null),
    todo('Book a dentist cleaning', 0, null, null),
    todo('Water the plants', 0, null, null, true),
    todo('Send the birthday card', 1, null, null, true),
  ]

  const chore = (title: string, count: number, unit: 'days' | 'weeks', lastDaysAgo: number): Chore => {
    const last = at(now, -lastDaysAgo, 9, 0)
    const nextDue = new Date(last.getTime() + count * (unit === 'days' ? 1 : 7) * DAY)
    return {
      ...base(now, next()),
      title,
      urgency: 1,
      claimed_by: null,
      created_by: SAMPLE_ME,
      updated_by: null,
      sort_order: n,
      notes: null,
      is_recurring: true,
      recurrence_count: count,
      recurrence_unit: unit,
      recurrence_days: null,
      last_completed_at: last.toISOString(),
      last_completed_by: SAMPLE_PARTNER,
      next_due_at: nextDue.toISOString(),
      cooldown_notified_at: null,
      is_done: false,
    }
  }
  const chores: Chore[] = [
    chore('Take out the recycling', 1, 'weeks', 8),
    chore('Water the plants', 3, 'days', 4),
    chore('Change the sheets', 2, 'weeks', 15),
    chore('Wipe down the fridge', 1, 'weeks', 2),
    chore('Vacuum the living room', 5, 'days', 1),
  ]

  const store = (name: string, color: string, order: number): Store => ({
    ...base(now, next()),
    name,
    is_online: false,
    url: null,
    address: null,
    lat: null,
    lng: null,
    geocoded_at: null,
    geocode_source: null,
    color_hex: color,
    emoji: null,
    sort_order: order,
  })
  const market = store('Corner Market', '#f5b83d', 0)
  const megamart = store('Mega Mart', '#e5484d', 1)
  const stores = [market, megamart]

  const item = (title: string, where: Store | null, quantity: string | null, claimed: string | null = null, done = false): ShoppingItem => ({
    ...base(now, next()),
    title,
    urgency: 1,
    claimed_by: claimed,
    created_by: SAMPLE_ME,
    updated_by: null,
    sort_order: n,
    store_id: where?.id ?? null,
    quantity,
    is_done: done,
    completed_at: done ? new Date(now.getTime() - 20 * 60_000).toISOString() : null,
    url: null,
    image_url: null,
    price_cents: null,
  })
  const shopping_items: ShoppingItem[] = [
    item('Milk', market, '1 gal'),
    item('Eggs', market, '1 dozen'),
    item('Bananas', market, null, SAMPLE_PARTNER),
    item('Coffee beans', market, null),
    item('Olive oil', market, null, null, true),
    item('Paper towels', megamart, '2'),
    item('Dish soap', megamart, null),
    item('Light bulbs', megamart, 'A19 warm'),
    item('Birthday candles', null, null),
  ]

  const wish = (title: string, desire: 1 | 2 | 3 | 4 | 5, price: number | null, owner: string | null): WishlistItem => ({
    ...base(now, next()),
    title,
    notes: null,
    url: null,
    price_cents: price,
    image_url: null,
    desire_level: desire,
    owner_id: owner,
    hidden_from: null,
    is_purchased: false,
    purchased_at: null,
    created_by: SAMPLE_ME,
    updated_by: null,
    sort_order: n,
  })
  const wishlist_items = [
    wish('Cast-iron pan', 4, 4500, null),
    wish('Hiking boots', 3, 12000, SAMPLE_ME),
    wish('Board game night set', 2, 3500, SAMPLE_PARTNER),
  ]

  const debt = (
    direction: Debt['direction'],
    who: string,
    cents: number,
    reason: string | null,
    daysAgo: number,
    paidToday = false,
    by = SAMPLE_ME,
  ): Debt => {
    const created = at(now, -daysAgo, 13, 0).toISOString()
    return {
      id: uid(next()),
      direction,
      counterparty: who,
      counterparty_key: who.toLowerCase(),
      amount_cents: cents,
      reason,
      notes: null,
      is_paid: paidToday,
      paid_at: paidToday ? at(now, 0, 9, 15).toISOString() : null,
      paid_by: paidToday ? SAMPLE_ME : null,
      created_by: by,
      updated_by: null,
      sort_order: n,
      created_at: created,
      updated_at: created,
    }
  }
  const debts: Debt[] = [
    debt('owed_to_us', 'Sam', 4200, 'Concert tickets', 14),
    debt('owed_to_us', 'Rivka', 1850, 'Pizza night', 3, false, SAMPLE_PARTNER),
    debt('we_owe', 'Dana', 6000, 'Gas money', 6),
    debt('we_owe', 'Dana', 2500, 'Parking', 2),
    debt('we_owe', 'Eli', 2500, 'Birthday gift split', 9, true),
  ]

  const dish = (name: string, emoji: string, kind: Dish['kind'], cost: number | null, ingredients: [string, string | null][]): Dish => ({
    ...base(now, next()),
    name,
    emoji,
    kind,
    ingredients: ingredients.map(([nm, amount]) => ({ name: nm, amount, cost_cents: null })),
    steps: [],
    servings: 4,
    cost_cents: cost,
    nutrition: {},
    source_url: null,
    source_kind: 'manual',
    image_url: null,
    notes: null,
    tags: [],
    created_by: SAMPLE_ME,
    updated_by: null,
  })
  const lemonChicken = dish('Lemon chicken', '🍋', 'main', 1400, [['Chicken thighs', '2 lb'], ['Lemons', '2'], ['Fresh thyme', '1 bunch'], ['Garlic', '4 cloves']])
  const potatoes = dish('Roasted potatoes', '🥔', 'side', 400, [['Potatoes', '2 lb'], ['Olive oil', '3 tbsp']])
  const lentil = dish('Lentil soup', '🍲', 'soup', 900, [['Lentils', '2 cups'], ['Carrots', '3'], ['Onion', '1']])
  const greek = dish('Greek salad + pita', '🥗', 'salad', 1200, [['Cucumber', '2'], ['Tomatoes', '4'], ['Feta', '8 oz'], ['Pita', '6']])
  const tacos = dish('Taco night', '🌮', 'main', 1800, [['Ground beef', '1 lb'], ['Tortillas', '12'], ['Salsa', '1 jar']])
  const dishes = [lemonChicken, potatoes, lentil, greek, tacos]

  // A Shabbat dinner from the built-in template (builtins.ts, slot 3).
  const SHABBAT_TEMPLATE = '5b2c1e10-0001-4d00-8000-000000000003'
  const meal = (name: string, emoji: string, day: number, courses: Dish[], template: string | null = null): Meal | null => {
    const date = at(now, day)
    const iso = new Date(now.getTime() - 3 * DAY).toISOString()
    return {
      id: uid(next()),
      name,
      emoji,
      occasion: template ? 'shabbat' : 'dinner',
      template_id: template,
      planned_for: isoDay(date),
      people: 2,
      courses: courses.map((d) => ({ role: d.kind, label: d.kind === 'main' ? 'Main' : 'Side', dish_id: d.id })),
      notes: null,
      created_by: SAMPLE_ME,
      updated_by: null,
      created_at: iso,
      updated_at: iso,
    }
  }
  // Tonight, then most of the rest of the week with two gaps to plan.
  const toSaturday = 6 - now.getDay()
  const meals: Meal[] = [meal('Lemon chicken', '🍋', 0, [lemonChicken, potatoes])!]
  const plan: [number, () => Meal | null][] = [
    [1, () => meal('Lentil soup', '🍲', 1, [lentil])],
    [2, () => meal('Greek salad + pita', '🥗', 2, [greek])],
    [4, () => meal('Taco night', '🌮', 4, [tacos])],
  ]
  for (const [offset, make] of plan) if (offset <= toSaturday) meals.push(make()!)
  // Friday night, whenever it falls this week.
  const toFriday = 5 - now.getDay()
  if (toFriday > 0 && toFriday !== 4) meals.push(meal('Shabbat dinner', '🕯️', toFriday, [], SHABBAT_TEMPLATE)!)

  const word = (term: string, pos: LexiconEntry['part_of_speech'], definition: string, example: string | null): LexiconEntry => ({
    ...base(now, next()),
    term,
    pronunciation: null,
    part_of_speech: pos,
    definition,
    example,
    origin: null,
    tags: [],
    created_by: SAMPLE_ME,
    updated_by: null,
  })
  const lexicon_entries = [
    word('Petrichor', 'noun', 'The smell of rain on dry earth.', 'Open the window, it smells like petrichor.'),
    word('Snackrifice', 'noun', 'Giving up the last snack so the other one can have it.', null),
    word('Couchlock', 'noun', 'The state of being too comfortable to get up for the remote.', null),
    word('Fridgegaze', 'verb', 'To stand at the open fridge hoping something new appeared.', null),
  ]

  const show = (title: string, stage: WatchShow['stage'], season: number | null, episode: number): WatchShow => {
    const episodes: WatchShow['episodes'] = []
    for (let s = 1; s <= 3; s++) for (let e = 1; e <= 8; e++) episodes.push([s, e, 42, `202${s}-0${Math.min(9, e)}-01`])
    return {
      ...base(now, next()),
      tvmaze_id: null,
      title,
      premiered: '2021-01-01',
      ended: null,
      status: 'Running',
      network: 'Sample Network',
      genres: ['Drama'],
      summary: null,
      poster_url: null,
      avg_runtime: 42,
      episodes,
      seasons: [1, 2, 3].map((s) => ({ n: s, eps: 8, premiere: `202${s}-01-01`, end: `202${s}-03-01` })),
      next_airdate: null,
      data_updated_at: null,
      stage,
      shelf_owner: null,
      shelf_order: n,
      lineup_order: n,
      live: false,
      plan_from: null,
      plan_to: null,
      current_season: season,
      current_episode: episode,
      progress_at: season ? new Date(now.getTime() - 2 * DAY).toISOString() : null,
      started_at: season ? new Date(now.getTime() - 20 * DAY).toISOString() : null,
      finished_at: null,
      watched_before: false,
      created_by: SAMPLE_ME,
      updated_by: null,
    }
  }
  const watch_shows = [
    show('The Lighthouse Keepers', 'watching', 2, 3),
    show('Kitchen Rivals', 'lineup', null, 0),
    show('Station Eleven Below', 'shelf', null, 0),
  ]

  const thing = (name: string, category: string, warrantyDays: number | null, location: string): InventoryItem => ({
    ...base(now, next()),
    name,
    brand: 'Acme',
    model: null,
    category,
    store: 'Mega Mart',
    price_cents: 12900,
    paid_by: null,
    purchased_on: isoDay(at(now, -300)),
    warranty_until: warrantyDays === null ? null : isoDay(at(now, warrantyDays)),
    warranty_lifetime: false,
    location,
    notes: null,
    drive_folder_id: null,
    drive_folder_url: null,
    notes_doc_id: null,
    cover_file_id: null,
    cover_thumb: null,
    files: [],
    created_by: SAMPLE_ME,
    updated_by: null,
  })
  const inventory_items = [
    thing('Vacuum', 'Cleaning', 21, 'Hall closet'),
    thing('Stand mixer', 'Kitchen', 400, 'Kitchen counter'),
    thing('Space heater', 'Heating', null, 'Bedroom'),
  ]

  const grant = (app: string): AppAccess => ({ profile_id: SAMPLE_ME, app_id: app, granted: true, granted_by: SAMPLE_ME, updated_at: stamp })
  const app_access = [grant('mikvah'), grant('medschool')]

  const note = (app: string, title: string, minutesAgo: number): AppNotification => ({
    id: uid(next()),
    profile_id: SAMPLE_ME,
    app_id: app,
    event: 'sample',
    title,
    body: null,
    deep_link: null,
    actor_id: SAMPLE_PARTNER,
    read_at: null,
    created_at: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
  })
  const notifications = [
    note('things', 'Bananas added to Shopping', 30),
    note('things', 'Return the library books was claimed', 90),
    note('meals', 'Taco night planned', 240),
  ]

  return {
    todos,
    chores,
    stores,
    shopping_items,
    wishlist_items,
    debts,
    dishes,
    meals,
    lexicon_entries,
    watch_shows,
    inventory_items,
    app_access,
    notifications,
    ...sampleCalendar(now),
  }
}

/**
 * A sample calendar in its counting days, in a made-up place with a real
 * time zone. The flow, hefsek and checks are invented and placed relative to
 * today so the Today screen always has something to show: counting, day four
 * of seven, with mikvah night three days out.
 */
function sampleCalendar(now: Date): Db {
  const tz = 'America/New_York'
  const home = { name: 'Sample city', lat: 40.7128, lng: -74.006, tz }
  const created = new Date(now.getTime() - 60 * DAY).toISOString()
  const today = isoDay(now)
  const dayOf = (offset: number) => isoDay(at(now, offset))
  let n = 900
  const ev = (kind: MkEventRow['kind'], t: number, result: MkEventRow['result'] = null, data: Record<string, unknown> = {}): MkEventRow => ({
    id: uid(++n),
    owner_id: SAMPLE_ME,
    kind,
    at: new Date(t).toISOString(),
    result,
    data,
    voided_at: null,
    created_at: created,
    updated_at: created,
  })
  const mk_events: MkEventRow[] = [
    ev('flow', zoned(dayOf(-9), 10, 0, tz)),
    ev('hefsek', zoned(dayOf(-4), 15, 45, tz), 'clean'),
    ev('moch', zoned(dayOf(-4), 19, 30, tz), 'clean'),
  ]
  for (let d = -3; d <= -1; d++) {
    mk_events.push(ev('bedikah', zoned(dayOf(d), 9, 0, tz), 'clean', { slot: 'morning' }))
    mk_events.push(ev('bedikah', zoned(dayOf(d), 15, 30, tz), 'clean', { slot: 'afternoon' }))
  }
  const morning = zoned(today, 9, 0, tz)
  if (morning < now.getTime()) mk_events.push(ev('bedikah', morning, 'clean', { slot: 'morning' }))

  const mk_shared: MkShared[] = [
    { id: SAMPLE_ME, partner_id: SAMPLE_PARTNER, snapshot: null, share_details: false, published_at: null, updated_at: created },
  ]
  const mk_settings: MkSettingsRow[] = [
    {
      id: uid(899),
      owner_id: SAMPLE_ME,
      settings: { home, tile: { name: 'Calendar', icon: 'calendar' } },
      effective_from: created,
      created_at: created,
      updated_at: created,
    },
  ]
  return { mk_shared, mk_settings, mk_events }
}

/** The tables the sample fills, for code that wants to know without building it. */
export const SAMPLE_TABLES: TableName[] = Object.keys(buildSampleDb(new Date('2026-01-05T12:00:00'))) as TableName[]
