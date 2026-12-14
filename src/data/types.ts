// Single source of truth for every shape that crosses the wire.
// `urgency` and `desire` are smallints with CHECK constraints in Postgres
// rather than enums, so widening them later doesn't need a migration.

/**
 * A member's stable handle. Was a union of exactly ('avi' | 'jackie') back when
 * the household was two people and the database agreed via a CHECK constraint.
 * Both are gone: the launcher adds guests, and a slug is now generated from the
 * person's name when an owner creates them (see the household Edge Function).
 */
export type ProfileSlug = string

/**
 * Three levels, read as a traffic light. The database still allows 0–3 from
 * when there were four, so anything stored as 3 is clamped on the way in
 * rather than migrated — old rows keep working and nothing needs backfilling.
 */
export const URGENCY = { LOW: 0, MEDIUM: 1, URGENT: 2 } as const
export type Urgency = 0 | 1 | 2

export const URGENCY_LEVELS: Urgency[] = [0, 1, 2]

export const URGENCY_META: Record<Urgency, { label: string; short: string }> = {
  0: { label: 'Low', short: 'Low' },
  1: { label: 'Medium', short: 'Med' },
  2: { label: 'Urgent', short: 'Urgent' },
}

/** Fold legacy 3s down to the new top level. */
export const normalizeUrgency = (value: number): Urgency =>
  (value >= 2 ? 2 : value <= 0 ? 0 : 1) as Urgency

export type Desire = 1 | 2 | 3 | 4 | 5

export const DESIRE_META: Record<Desire, { label: string }> = {
  1: { label: 'Someday' },
  2: { label: 'Would be nice' },
  3: { label: 'Want it' },
  4: { label: 'Really want it' },
  5: { label: 'Must have' },
}

export type RecurrenceUnit = 'hours' | 'days' | 'weeks' | 'months' | 'years' | 'weekdays'

/**
 * 0 (Sunday) .. 6 (Saturday) — matching both JS `Date.getDay()` and Postgres
 * `extract(dow from ...)`, so no conversion table has to be kept in step on
 * either side of the wire.
 */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6

export const WEEKDAY_LABELS: Record<Weekday, { short: string; letter: string }> = {
  0: { short: 'Sun', letter: 'S' },
  1: { short: 'Mon', letter: 'M' },
  2: { short: 'Tue', letter: 'T' },
  3: { short: 'Wed', letter: 'W' },
  4: { short: 'Thu', letter: 'T' },
  5: { short: 'Fri', letter: 'F' },
  6: { short: 'Sat', letter: 'S' },
}
export type ThemeMode = 'system' | 'light' | 'dark' | 'oled'
export type HapticIntensity = 'off' | 'subtle' | 'normal' | 'heavy'
export type NavApp = 'google' | 'waze' | 'apple'

export interface Profile {
  id: string
  slug: ProfileSlug
  display_name: string
  avatar_emoji: string
  /**
   * Optional photo, held as a data URI. Two people do not justify configuring
   * a storage bucket, and the image is downscaled hard before it is saved.
   */
  avatar_url: string | null
  color_hex: string
  created_at: string
}

export type NotifyEvent =
  | 'claim_complete'
  | 'cooldown_ready'
  | 'urgent_added'
  | 'any_added'
  | 'item_edited'

export interface ProfileSettings {
  profile_id: string
  theme_mode: ThemeMode
  accent_hex: string
  font_scale: number
  haptic_intensity: HapticIntensity
  /** Per-event opt-outs. Absent key = enabled. */
  haptic_events: Partial<Record<HapticEventName, boolean>>
  sound_enabled: boolean
  reduce_motion: boolean
  /** iOS 17.4+ `<input type="checkbox" switch>` haptic hack. Off by default. */
  ios_native_switch: boolean
  nav_app: NavApp
  notify_events: Partial<Record<NotifyEvent, boolean>>
  /**
   * Which recurrence presets show as quick picks, by label. Empty means the
   * built-in default set.
   */
  recurrence_presets: string[]
  /** Reserved so SMS can be added later without a migration. */
  phone_e164: string | null
  updated_at: string
}

export type HapticEventName =
  | 'tap'
  | 'toggleOn'
  | 'toggleOff'
  | 'claim'
  | 'complete'
  | 'delete'
  | 'swipeThreshold'
  | 'longPress'
  | 'dragStart'
  | 'snap'
  | 'success'
  | 'warning'
  | 'error'
  // The Owe list's swipe-to-pay. `zipperTick` fires once per detent crossed
  // rather than once per gesture, which is what makes the drag feel like a
  // zipper being pulled instead of a slider being moved.
  | 'zipperTick'
  | 'zipperDone'

export interface HouseholdSettings {
  singleton: true
  /**
   * Whether the pre-launcher shared PIN is still accepted.
   *
   * Optional because rows written before 015_launcher.sql have no such column,
   * and an older client reading a newer row must not treat "absent" as "off" —
   * that would be the one value it can never recover from on its own.
   */
  legacy_auth_enabled?: boolean
  home_label: string | null
  home_address: string | null
  home_lat: number | null
  home_lng: number | null
  /**
   * Days to keep finished to-dos and bought shopping items before they are
   * removed. 0 disables clearing entirely. Shared, because it changes the
   * data both of you see rather than just how it looks.
   */
  auto_clear_days: number
  /**
   * Secret in the calendar feed URL. null means calendar sync is off — the
   * Edge Function refuses every request in that state. Regenerating it revokes
   * any URL already handed out.
   */
  calendar_token: string | null
  /** Minutes before a chore is due that the calendar should remind you. 0 = never. */
  calendar_alarm_minutes: number
  /**
   * Secret in the voice-add URL (Siri / Google). null means voice adding is
   * off and the Edge Function refuses every request. Separate from
   * calendar_token so revoking one doesn't revoke the other.
   */
  voice_token: string | null
  updated_at: string
}

/** Fields shared by todos, chores and shopping items. */
interface ListItemBase {
  id: string
  title: string
  urgency: Urgency
  claimed_by: string | null
  created_by: string | null
  /** Who last edited the row — distinct from created_by/claimed_by, set on every edit-sheet save. */
  updated_by: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface Todo extends ListItemBase {
  notes: string | null
  is_done: boolean
  completed_by: string | null
  completed_at: string | null
  /**
   * When this is due. Null means no deadline, which is the normal case.
   * Distinct from a chore's next_due_at: nothing derives this, someone chose it.
   */
  due_at: string | null
}

export interface Chore extends ListItemBase {
  notes: string | null
  is_recurring: boolean
  /** Null when recurrence_unit is 'weekdays' — that mode is driven by recurrence_days instead. */
  recurrence_count: number | null
  recurrence_unit: RecurrenceUnit | null
  /** Set only when recurrence_unit is 'weekdays'. e.g. [2, 3] for "Tuesdays and Wednesdays". */
  recurrence_days: Weekday[] | null
  last_completed_at: string | null
  last_completed_by: string | null
  /** Maintained by a DB trigger — generated columns can't do this (see plan). */
  next_due_at: string | null
  cooldown_notified_at: string | null
  is_done: boolean
}

export interface Store {
  id: string
  name: string
  /** Online stores are excluded from trip planning and carry no coordinates. */
  is_online: boolean
  url: string | null
  address: string | null
  lat: number | null
  lng: number | null
  geocoded_at: string | null
  geocode_source: 'photon' | 'nominatim' | 'manual' | null
  color_hex: string
  emoji: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

export interface ShoppingItem extends ListItemBase {
  store_id: string | null
  quantity: string | null
  is_done: boolean
  completed_at: string | null
  /** A product link for an online-store item, the same way wishlist items carry one. */
  url: string | null
  image_url: string | null
  price_cents: number | null
}

export interface WishlistItem {
  id: string
  title: string
  notes: string | null
  url: string | null
  price_cents: number | null
  image_url: string | null
  desire_level: Desire
  owner_id: string | null
  /**
   * Someone this item is kept from, enforced by the database: their phone
   * never receives the row. Null for everyone.
   */
  hidden_from?: string | null
  is_purchased: boolean
  purchased_at: string | null
  created_by: string | null
  updated_by: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

/**
 * A plain-language feed of what changed, independent of push delivery — see
 * supabase/011_activity_and_edits.sql's log_activity() trigger, which writes
 * these rows.
 */
export interface ActivityLog {
  id: string
  table_name: 'todos' | 'chores' | 'shopping_items' | 'wishlist_items'
  row_id: string
  title: string
  event:
    | 'added'
    | 'edited'
    | 'completed'
    | 'uncompleted'
    | 'claimed'
    | 'unclaimed'
    | 'deleted'
    // Someone took a claim off someone else. The only event with two people in
    // it, which is why `subject_id` exists.
    | 'stolen'
  actor_id: string | null
  /**
   * Who the event happened TO. Only ever set for 'stolen' — the person the
   * claim was taken from. Optional because rows written before 016 have no
   * such column.
   */
  subject_id?: string | null
  created_at: string
}

export interface TripStop {
  store_id: string
  name: string
  lat: number
  lng: number
  address: string | null
  overridden: boolean
}

export interface ShoppingTrip {
  id: string
  created_by: string | null
  stops: TripStop[]
  ordered_index: number[]
  total_distance_m: number | null
  total_duration_s: number | null
  routed_with: 'osrm' | 'haversine'
  created_at: string
}

export type TabKey = 'todos' | 'chores' | 'shopping' | 'wishlist'

// ---------------------------------------------------------------------------
// Launcher
// ---------------------------------------------------------------------------

/**
 * What a member may do beyond using the apps they've been granted.
 *
 * Only `owner` is load-bearing — it gates people management and access grants,
 * and the Edge Function checks it server-side rather than trusting this. The
 * split between `member` and `guest` is presentational today: both need an
 * explicit grant per app, and the label just says which of the two kinds of
 * person you are looking at in the people list.
 */
export type MemberRole = 'owner' | 'member' | 'guest' | 'agent'

/** Permission. Absent row means "no", except for owners. */
export interface AppAccess {
  profile_id: string
  app_id: string
  granted: boolean
  granted_by: string | null
  updated_at: string
}

/** Taste — hiding an app you are allowed to use, and ordering the grid. */
export interface AppPref {
  profile_id: string
  app_id: string
  hidden: boolean
  sort_order: number
  updated_at: string
}

/**
 * How one app is allowed to interrupt you.
 *
 * `enabled` and `push` are deliberately separate: turning an app down to
 * "badge me, don't buzz me" is the common ask and one boolean can't say it.
 */
export interface AppNotifyPref {
  profile_id: string
  app_id: string
  enabled: boolean
  push: boolean
  sound: string | null
  haptic: 'off' | 'subtle' | 'normal' | 'heavy'
  events: Record<string, boolean>
  updated_at: string
}

/**
 * One row per recipient. Read state is per person and it is the whole basis of
 * the badge counts, so a shared row would need a side table to record it.
 */
export interface AppNotification {
  id: string
  profile_id: string
  app_id: string
  event: string
  title: string
  body: string | null
  /** Opaque to the launcher; the owning app decides what it means. */
  deep_link: Record<string, unknown> | null
  actor_id: string | null
  read_at: string | null
  created_at: string
}

export type DebtDirection = 'owed_to_us' | 'we_owe'

/**
 * One entry on either Owe list.
 *
 * `counterparty` is free text because these people mostly aren't launcher
 * members — the cousin, the landlord, whoever covered dinner. `counterparty_key`
 * is the normalised form a Postgres trigger maintains, and it is what the
 * summary groups on so "Sam", "sam" and " Sam " total as one person.
 */
export interface Debt {
  id: string
  direction: DebtDirection
  counterparty: string
  counterparty_key: string
  /** Integer cents. Money in floats is how you end up owing $19.999999999998. */
  amount_cents: number
  reason: string | null
  notes: string | null
  is_paid: boolean
  paid_at: string | null
  paid_by: string | null
  created_by: string | null
  updated_by: string | null
  sort_order: number
  created_at: string
  updated_at: string
}

// --- Meals -------------------------------------------------------------------

/** What role a dish plays on the table. Also what a template slots by. */
export type DishKind =
  | 'main'
  | 'side'
  | 'soup'
  | 'salad'
  | 'bread'
  | 'dessert'
  | 'drink'
  | 'snack'
  | 'other'

export const DISH_KINDS: DishKind[] = [
  'main', 'side', 'soup', 'salad', 'bread', 'dessert', 'drink', 'snack', 'other',
]

export interface Ingredient {
  name: string
  /** Free text — "2 cups", "a pinch". Never normalised, never summed. */
  amount: string | null
  /** What this one ingredient cost, in cents, if you happen to know. */
  cost_cents: number | null
}

/**
 * Per serving. Every key optional: a dish typed in by hand usually has none
 * of these, one imported from a recipe site usually has all of them, and the
 * totals treat a missing value as unknown rather than as zero.
 */
export interface Nutrition {
  calories?: number | null
  protein_g?: number | null
  carbs_g?: number | null
  fat_g?: number | null
  fiber_g?: number | null
  sodium_mg?: number | null
}

export const NUTRITION_KEYS: (keyof Nutrition)[] = [
  'calories', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sodium_mg',
]

export type DishSource = 'manual' | 'web' | 'instagram'

export interface Dish {
  id: string
  name: string
  emoji: string
  kind: DishKind
  ingredients: Ingredient[]
  steps: string[]
  servings: number
  /** The whole dish, in cents. Null is "not entered", shown blank, not $0. */
  cost_cents: number | null
  nutrition: Nutrition
  /**
   * Whether `nutrition` is worked out from the ingredients (see
   * apps/meals/macros.ts) rather than typed in. Optional because rows written
   * before 020_nutrition_auto.sql don't carry it; absent means typed.
   */
  nutrition_auto?: boolean
  source_url: string | null
  source_kind: DishSource
  image_url: string | null
  notes: string | null
  tags: string[]
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface TemplateSlot {
  role: DishKind
  /** What the slot is called on this occasion: "Round challah", not "bread". */
  label: string
}

export interface MealTemplate {
  id: string
  name: string
  emoji: string
  /** 'weeknight' | 'special' | 'shabbat' | 'holiday' | anything else typed in. */
  occasion: string
  slots: TemplateSlot[]
  /** How many this occasion is usually for; a meal planned from it starts here. */
  people: number
  is_builtin: boolean
  sort_order: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

/** A template slot with a dish in it — or not yet. */
export interface MealCourse extends TemplateSlot {
  dish_id: string | null
}

export interface Meal {
  id: string
  name: string
  emoji: string
  occasion: string
  template_id: string | null
  /** ISO date (YYYY-MM-DD) or null for a saved combination with no date. */
  planned_for: string | null
  /** Headcount. Batches, scaled amounts and cost are all derived from this. */
  people: number
  courses: MealCourse[]
  notes: string | null
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// A&J Encyclopedia
// ---------------------------------------------------------------------------

export const PARTS_OF_SPEECH = [
  'noun', 'verb', 'adjective', 'adverb', 'interjection', 'phrase', 'name', 'other',
] as const
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number]

/**
 * One word in the household's own dictionary.
 *
 * Laid out like a real entry — headword, pronunciation, part of speech,
 * definition, an example, and an origin — because the form is half the joke:
 * a made-up word treated with full lexicographic seriousness. Everything but
 * the term and the definition is optional, since most entries will be typed
 * on a phone in the middle of the conversation that produced them.
 */
export interface LexiconEntry {
  id: string
  term: string
  pronunciation: string | null
  part_of_speech: PartOfSpeech
  definition: string
  example: string | null
  /** Where it came from — for a private word, usually a story, not a language. */
  origin: string | null
  tags: string[]
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Watched
// ---------------------------------------------------------------------------

/**
 * Where a show sits. One row per show for its whole life — shelf, lineup,
 * playing, watched — so its ratings and history stay in one place.
 */
export type WatchStage = 'shelf' | 'lineup' | 'watching' | 'watched' | 'dropped'

/** [season, number, runtime minutes | null, airdate "YYYY-MM-DD" | null] */
export type EpisodeTuple = [number, number, number | null, string | null]

/** One season as TVmaze announces it, including seasons with no episodes yet. */
export interface SeasonInfo {
  n: number
  /** Episodes planned, when announced. Can exceed the episodes listed so far. */
  eps: number | null
  premiere: string | null
  end: string | null
}

export interface WatchShow {
  id: string
  /** Null for a show typed in by hand. */
  tvmaze_id: number | null
  title: string
  premiered: string | null
  ended: string | null
  /** TVmaze's words: Running, Ended, To Be Determined, In Development. */
  status: string | null
  network: string | null
  genres: string[]
  summary: string | null
  poster_url: string | null
  avg_runtime: number | null
  episodes: EpisodeTuple[]
  seasons: SeasonInfo[]
  next_airdate: string | null
  data_updated_at: string | null
  stage: WatchStage
  /** Whose shelf. Null is the shared one. */
  shelf_owner: string | null
  shelf_order: number
  lineup_order: number
  /** Watch it as it airs, alongside whatever else is on. */
  live: boolean
  plan_from: number | null
  plan_to: number | null
  current_season: number | null
  /** Episodes done within current_season, as of progress_at. */
  current_episode: number
  /** When someone last said where they were. Null: estimate it. */
  progress_at: string | null
  started_at: string | null
  finished_at: string | null
  /** Added after the fact to be rated. Never counts toward the pace. */
  watched_before: boolean
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

/** When one season was started and finished — what the pace is measured from. */
export interface WatchSeason {
  id: string
  show_id: string
  season: number
  /** The show's title when the row was made — for notifications. */
  show_title: string | null
  started_at: string | null
  finished_at: string | null
  watched_before: boolean
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

/** One episode watched, and when — what the pace learns from. */
export interface WatchView {
  id: string
  show_id: string
  season: number
  episode: number
  watched_at: string
  /** The episode's length when logged. */
  minutes: number | null
  created_by: string | null
  created_at: string
  updated_at: string
}

/** One person's score for a season, or for the whole show when season is 0. */
export interface WatchRating {
  id: string
  show_id: string
  season: number
  profile_id: string
  /** The score doubled, so half points are whole: 17 is 8.5. */
  score_x2: number
  created_at: string
  updated_at: string
}

export interface WatchSettings {
  singleton: true
  pace_mode: 'auto' | 'manual'
  /** Minutes of TV a week. */
  pace_minutes: number
  updated_by: string | null
  updated_at: string
}

// ---------------------------------------------------------------------------
// Inventory
// ---------------------------------------------------------------------------

/**
 * What a file in an item's Drive folder is for.
 *
 *   photo — a picture of the thing itself; one of them is the overall photo
 *   part  — a spare part, an accessory, whatever came in the box besides it
 *   doc   — paperwork: the manual, the warranty, a receipt, a scan of any
 */
export type InventoryFileKind = 'photo' | 'part' | 'doc'

/** One file in an item's Drive folder, as the app knows it. */
export interface InventoryFile {
  /** The Drive file id. */
  id: string
  kind: InventoryFileKind
  name: string
  mime: string
  /** Open it in Drive. */
  url: string
  size: number | null
  added_at: string
}

/**
 * Something the household bought and wants to keep the paperwork for.
 *
 * The files are in Google Drive, one folder per item; this row is the details
 * the app sorts by and which file is which. See supabase/023_inventory.sql.
 */
export interface InventoryItem {
  id: string
  name: string
  brand: string | null
  model: string | null
  category: string | null
  store: string | null
  price_cents: number | null
  /** Free text — "bubby" paid for the cooler. */
  paid_by: string | null
  /** YYYY-MM-DD */
  purchased_on: string | null
  /** YYYY-MM-DD */
  warranty_until: string | null
  /**
   * Covered for as long as it's owned; `warranty_until` is ignored when set.
   * Optional because rows written before 024_inventory_lifetime.sql lack it.
   */
  warranty_lifetime?: boolean
  location: string | null
  notes: string | null
  drive_folder_id: string | null
  drive_folder_url: string | null
  notes_doc_id: string | null
  cover_file_id: string | null
  /** A small data: URI of the overall photo, so the list never waits on Drive. */
  cover_thumb: string | null
  files: InventoryFile[]
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

// ---------------------------------------------------------------------------
// Med School 2028
// ---------------------------------------------------------------------------

/**
 * One person's medical school plan. See supabase/025_medschool.sql. Every
 * row comes in through the app's Import; nothing personal is in the code.
 *
 * Dates are calendar days, `YYYY-MM-DD`, read in the phone's own time zone.
 */

/** Where an anchored task's date comes from. See apps/medschool/dates.ts. */
export type MsAnchor =
  | 'T'
  | 'score'
  | 'd60'
  | 'd30'
  | 'd10'
  | 'contentStart'
  | 'practice'
  | 'fl'
  | 'taper'
  | 'csiFile'
  | 'csiInterview'
  | 'csiLetter'
  | 'studyBlock1End'
  | 'studyBlock2End'
  | 'studyBlock3End'
  | 'studyBlock4End'

export interface MsCalendarRow {
  testDate: string
  scoreRelease: string
  deadline60: string
  deadline30: string
  deadline10: string
  selectCentersOnly?: boolean
}

export interface MsContact {
  name: string
  role?: string
  room?: string
  phone?: string
  email?: string
}

/**
 * The parts of the plan that are read and never edited in the app, kept as
 * the plan had them so an Export gives back what an Import was given. All
 * optional: the app shows what's there.
 */
export interface MsReference {
  snapshotDate?: string
  about?: string
  /** Day study proper begins; anchors `contentStart`. */
  contentStart?: string
  testCenter?: string | null
  commencement?: { date: string; time?: string; place?: string; note?: string }
  schedulingPreference?: string
  mcatCalendar2027?: MsCalendarRow[]
  mcatFees?: {
    registration?: number
    feeAssistanceRegistration?: number
    reschedule?: Record<string, number | string>
    cancelRefund?: Record<string, number>
  }
  letterStatuses?: string[]
  committee?: { rules?: string[]; requirements?: string[]; contacts?: MsContact[] }
  record?: {
    source?: string
    notes?: string[]
    openRequirement?: string
    gpaRules?: {
      scale?: Record<string, number>
      excluded?: string[]
      amcasScience?: string
      aacomasScience?: string
      ambiguous?: string
    }
    [key: string]: unknown
  }
  decisions?: string[]
  studyMethod?: string[]
  /**
   * The study phases' words. `m-b1`…`m-b4` are the four content blocks;
   * `m-light` is the light start before them.
   */
  studyBlocks?: { id: string; title: string; focus?: string; hoursPerWeek?: string }[]
  resources?: string[]
  testDayRules?: string[]
  people?: { name: string; role?: string }[]
  links?: Record<string, unknown>
  [key: string]: unknown
}

export interface MsSettings {
  singleton: true
  test_date: string | null
  booked: boolean
  order_number: string | null
  target_score: number | null
  show_estimated: boolean
  reference: MsReference
  updated_by: string | null
  updated_at: string
}

export interface MsTask {
  id: string
  title: string
  area: string
  due_fixed: string | null
  due_anchor: MsAnchor | null
  due_offset: number
  /** Resolved for the current test date, kept current by the app. */
  due_on: string | null
  hard: boolean
  estimated: boolean
  note: string | null
  builtin: boolean
  hidden: boolean
  done_at: string | null
  done_by: string | null
  reminded_early_for: string | null
  reminded_day_for: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MsCounter {
  id: string
  label: string
  unit: string
  target: number
  undated: number
  note: string | null
  cap: number | null
  cap_note: string | null
  sort: number
  updated_at: string
}

export interface MsCounterLog {
  id: string
  counter_id: string
  on_date: string
  amount: number
  note: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MsEligibility {
  id: string
  title: string
  note: string | null
  met: boolean
  /** The same thing as this task; its done state is the answer. */
  task_id: string | null
  sort: number
  updated_at: string
}

export type MsLetterStatus = 'not_asked' | 'asked' | 'agreed' | 'received'

export interface MsLetter {
  id: string
  title: string
  note: string | null
  status: MsLetterStatus
  asked_on: string | null
  agreed_on: string | null
  received_on: string | null
  sort: number
  updated_at: string
}

export type MsCategory = 'bio' | 'chem' | 'phys' | 'math' | 'other'

export interface MsCourse {
  id: string
  term: string
  code: string
  title: string | null
  grade: string | null
  credits: number
  category: MsCategory
  category_note: string | null
  /** Counted as science here, but the application service might not. */
  maybe_nonscience: boolean
  imported: boolean
  sort: number
  updated_at: string
}

export interface MsPractice {
  id: string
  taken_on: string
  source: string | null
  total: number | null
  cp: number | null
  cars: number | null
  bb: number | null
  ps: number | null
  note: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MsQuestion {
  id: string
  text: string
  done: boolean
  done_at: string | null
  sort: number
  updated_at: string
}

/** See supabase/026_medschool_experiences.sql. */
export const MS_EXPERIENCE_KINDS = [
  'shadowing',
  'service',
  'clinical_volunteer',
  'clinical_paid',
  'research',
  'club',
  'employment',
  'leadership',
  'other',
] as const
export type MsExperienceKind = (typeof MS_EXPERIENCE_KINDS)[number]

export const MS_EXPERIENCE_STATUSES = ['prospect', 'reached_out', 'onboarding', 'active', 'done', 'declined'] as const
export type MsExperienceStatus = (typeof MS_EXPERIENCE_STATUSES)[number]

export interface MsExperience {
  id: string
  kind: MsExperienceKind
  /** The organization, or the person or program's name. */
  name: string
  role: string | null
  contact: string | null
  location: string | null
  /** "2021", "2021-03" or "2021-03-05". */
  start_on: string | null
  /** Same shape; null while it's still going. */
  end_on: string | null
  status: MsExperienceStatus
  notes: string | null
  description: string | null
  specialty: string | null
  physician_type: 'MD' | 'DO' | null
  cap_hours: number | null
  cap_until: string | null
  /** Hours, or meetings for a club, that aren't in the log. */
  prior: number
  prior_as_of: string | null
  /** An ms_counters id: the committee target this counts towards. */
  counts_toward: string | null
  letter_id: string | null
  sort: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MsExperienceLog {
  id: string
  experience_id: string
  on_date: string
  /** "07:30" or "07:30:00", as Postgres hands a time back. */
  start_time: string | null
  end_time: string | null
  /** Null only for a club meeting, which counts as one. */
  hours: number | null
  note: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MsExperienceStep {
  id: string
  experience_id: string
  title: string
  due_on: string | null
  done_at: string | null
  done_by: string | null
  sort: number
  updated_at: string
}

// ---------------------------------------------------------------------------
// Mikvah Calendar (027). Her records are readable by her profile alone unless
// she turns sharing on; the database enforces it, not this file. Nothing is
// deleted: a mistaken entry is voided.
// ---------------------------------------------------------------------------

/** One raw event. Every status and date is recomputed from these. */
export interface MkEventRow {
  id: string
  owner_id: string
  kind:
    | 'flow' | 'hefsek' | 'moch' | 'bedikah' | 'stain' | 'immersion' | 'pregnancy' | 'birth'
    | 'miscarriage' | 'kallah' | 'medication' | 'symptom' | 'menopause' | 'seed' | 'kavua' | 'ruling' | 'nursing'
  at: string
  result: 'clean' | 'not_clean' | 'question' | null
  data: Record<string, unknown>
  voided_at: string | null
  created_at: string
  updated_at: string
}

/** One version of her settings. A change is a new row, never an edit. */
export interface MkSettingsRow {
  id: string
  owner_id: string
  settings: Record<string, unknown>
  effective_from: string
  created_at: string
  updated_at: string
}

export interface MkTrip {
  id: string
  owner_id: string
  name: string
  lat: number
  lng: number
  tz: string
  from_day: string
  to_day: string
  voided_at: string | null
  created_at: string
  updated_at: string
}

export interface MkMemo {
  id: string
  owner_id: string
  day: string
  body: string
  voided_at: string | null
  created_at: string
  updated_at: string
}

export interface MkContact {
  id: string
  owner_id: string
  name: string
  phone: string | null
  note: string | null
  sort: number
  voided_at: string | null
  created_at: string
  updated_at: string
}

/** A correction to one citation in the rule registry. */
export interface MkSourceNote {
  id: string
  owner_id: string
  rule_id: string
  idx: number
  ref: string | null
  checked: boolean | null
  created_at: string
  updated_at: string
}

/** What his phone shows, published by hers. id is her profile. */
export interface MkShared {
  id: string
  partner_id: string | null
  snapshot: unknown
  share_details: boolean
  published_at: string | null
  updated_at: string
}

/** His inputs for her calendar. id is his profile. */
export interface MkPartner {
  id: string
  owner_id: string
  away: { from: string; to: string }[]
  shiva: { from: string; to: string }[]
  prefs: Record<string, unknown>
  updated_at: string
}

/** One queued reminder for one person. */
export interface MkReminder {
  id: string
  owner_id: string
  target_id: string
  fire_at: string
  title: string
  body: string
  rule_id: string | null
  cancelled: boolean
  sent_at: string | null
  created_at: string
  updated_at: string
}

// --- Nano (029_nano.sql) -------------------------------------------------------

/** A request handed to Nano from an app's Nano button. */
export interface NanoAsk {
  id: string
  /** Set by the database to the signed-in member: never trusted from a client. */
  asked_by: string
  app_id: string
  screen: string | null
  item_table: string | null
  item_id: string | null
  item_title: string | null
  body: string
  status: 'waiting' | 'working' | 'answered' | 'failed' | 'cancelled' | 'expired'
  answer: string | null
  created_at: string
  updated_at: string
}

/** Nano's heartbeat, one row, touched by the brain every 30 seconds. */
export interface NanoStatus {
  singleton: true
  last_seen_at: string | null
  version: string | null
  updated_at: string
}

/** Household-wide Nano settings, one row, changed by Avi or Jackie. */
export interface NanoSettings {
  singleton: true
  /** Off until Avi moves the Med School data role to her. */
  medschool_writes: boolean
  /** Her WhatsApp number, for the Calendar's button. */
  whatsapp: string | null
  updated_by: string | null
  updated_at: string
}

/** One row of Nano's change log. Read on demand, never synced whole. */
export interface NanoChange {
  id: string
  at: string
  table_name: string
  row_key: string
  op: 'insert' | 'update' | 'delete'
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  acting_for: string | null
  ask_id: string | null
  undone_at: string | null
  undone_by: string | null
}

/** Something Nano wants to do that needs Avi's code first. */
export interface NanoApproval {
  id: string
  created_at: string
  kind: 'delete' | 'update' | 'member' | 'access' | 'code'
  /** What it will do, in her words: what Avi sees where he approves it. */
  summary: string
  table_name: string | null
  max_rows: number | null
  target_profile: string | null
  status: 'waiting' | 'approved' | 'used' | 'cancelled'
  approved_at: string | null
  used_at: string | null
}

/** A count of something the household uses up (Things › Stock). */
export interface ThingsStock {
  id: string
  name: string
  unit: string | null
  on_hand: number
  /** At or below this, it goes on the shopping list. Null: never automatically. */
  low_at: number | null
  store_id: string | null
  auto_add: boolean
  /** The open shopping item this count put on the list, so it isn't added twice. */
  shopping_item_id: string | null
  sort_order: number
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

/** Her switch for Nano reading her calendar. id is her profile. */
export interface MkNano {
  id: string
  can_read: boolean
  updated_at: string
}

// --- Finance (032) ----------------------------------------------------------
//
// Read-only money: what Nano copies out of the banks' alert emails. Members
// rename accounts, fix categories and mark alerts seen; nothing here pays,
// transfers or sends. See docs/finance-contract.md.

export type FinInstitution = 'chase' | 'td'
export type FinAccountKind = 'checking' | 'savings' | 'credit_card'

export interface FinAccount {
  id: string
  institution: FinInstitution
  kind: FinAccountKind
  nickname: string
  /** The last four digits, and never more. */
  last4: string
  /** As the bank states it, in cents: for a card, what is owed. Null until Nano has seen one. */
  balance_cents: number | null
  balance_at: string | null
  /** Out of the vault and its totals (a closed account). */
  hidden: boolean
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface FinTransaction {
  id: string
  account_id: string
  posted_at: string
  /** Signed cents: negative is money out, positive is money in. */
  amount_cents: number
  merchant: string
  description: string | null
  category: string | null
  /** Who set the category last; a member's choice is never overwritten by Nano. */
  category_by: string | null
  source: 'email'
  /** SHA-256 (hex) of the email's id — never the email. */
  source_ref: string
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export type FinAlertKind = 'large' | 'unusual' | 'low_balance' | 'overdrawn'

export interface FinAlert {
  id: string
  kind: FinAlertKind
  account_id: string
  transaction_id: string | null
  /** The charge (signed, as in the transaction) or the balance. */
  amount_cents: number | null
  /** The line it crossed, for 'large' and 'low_balance'. */
  threshold_cents: number | null
  /** Nano's reason for an 'unusual' flag. */
  note: string | null
  /** When what it's about happened. */
  as_of: string
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
}

export interface FinAlertSeen {
  id: string
  alert_id: string
  profile_id: string
  seen_at: string
}

export interface FinSettings {
  singleton: true
  /** A charge bigger than this raises an alert. */
  alert_over_cents: number
  /** A checking or savings balance under this raises an alert. */
  low_balance_cents: number
  updated_by: string | null
  updated_at: string
}
