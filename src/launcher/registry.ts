import type { ComponentType } from 'react'
import type { IconName } from '@/components/primitives/Icon'
import { WatchedLogo } from '@/apps/watched/Logo'
import { MedSchoolLogo } from '@/apps/medschool/Logo'

/**
 * Every app the launcher knows about.
 *
 * The registry is the single place an app is declared, and everything else
 * derives from it: the home grid, the visibility list in settings, the per-app
 * notification preferences, the access checkboxes when adding a person, and
 * the badge counts. Adding an app is one entry here plus a screen component —
 * nothing else needs to learn its name.
 *
 * `id` is written into `app_access.app_id`, `notifications.app_id` and the
 * preference tables, so it is a permanent key: renaming one orphans every
 * grant and every stored preference for that app. Change the `name` instead,
 * which is only ever displayed.
 */
export interface AppDef {
  id: string
  name: string
  /** One line under the name on the home tile and in settings. */
  blurb: string
  icon: IconName
  /**
   * Drawn on the home tile instead of `icon`, for an app with a mark of its
   * own. `icon` still names it everywhere a one-colour glyph is needed — the
   * notification centre, settings lists.
   */
  logo?: ComponentType<{ size?: number }>
  /** Tile colour. Also tints that app's rows in the notification centre. */
  color: string
  /**
   * Where this app can actually run.
   *
   * For an app that needs something only the Android build has. On iPhone
   * such an app is not "broken", it is genuinely impossible, and listing the
   * platforms lets the launcher say that plainly on the tile rather than
   * opening a screen that cannot work. Every app today runs on both.
   */
  platforms: ('android' | 'web')[]
  /**
   * Apps every member gets without an explicit grant.
   *
   * Only for things with nothing private in them. Anything holding money or
   * personal history stays opt-in, so a guest added in a hurry doesn't land on
   * the Owe list by default.
   */
  defaultForEveryone?: boolean
  /**
   * Shown only to members with an explicit grant — owners included, who
   * otherwise see everything.
   *
   * For an app that belongs to one person rather than the household. It is a
   * display rule: the database still answers to `has_app()`, which lets
   * owners and the shared household sign-in read the rows. It keeps the tile
   * and the alerts where they belong, not the data from someone determined.
   */
  explicitGrant?: boolean
  /**
   * The owners' alone, whatever the grants say: never offered as a grant
   * when adding or editing a person, and refused by the database for anyone
   * who isn't an owner (Finance: `fin_member()` in 032_finance.sql). Unlike
   * `explicitGrant`, both owners always have it.
   */
  ownersOnly?: boolean
  /**
   * Sends no launcher notifications, so Settings › Notifications leaves it
   * out rather than offering switches that do nothing.
   */
  silent?: boolean
  /**
   * How Nano reaches this app. Required: every app is planned with Nano
   * access from the start, and a test fails for one without it.
   *
   * The rules themselves are the database's (029_nano.sql): this names the
   * tables they must cover, so a table added here and forgotten there fails
   * the same test.
   */
  nano: NanoAccess
}

export interface NanoAccess {
  /** Every table this app keeps its data in. */
  tables: string[]
  /**
   * What a friend's request may reach: their own rows, their own rows to read
   * only, or nothing at all. Avi and Jackie reach everything either way.
   */
  friends: 'own' | 'own-read' | 'never'
  /**
   * Pixels from the bottom for the floating Nano button, to clear whatever
   * the app draws there (a tab dock, an add bar).
   */
  buttonBottom: number
  /**
   * The button opens a private WhatsApp chat instead of saving a request,
   * so nothing from this app is ever written to a table on Nano's behalf.
   */
  private?: boolean
  /**
   * The app draws its own Nano button in its header (NanoHeaderButton), so
   * the floating one is left out. `buttonBottom` still names where the
   * floating one would go.
   */
  inHeader?: boolean
}

/*
  The order here is the home screen's default order (a member's own order in
  app_prefs wins): Things across the top, then Meals, Owe & Owed, Finance,
  Inventory, Watched, the Encyclopedia, Med School and the calendar.
*/
export const APPS: AppDef[] = [
  {
    id: 'things',
    name: 'Things',
    blurb: 'To-dos, chores, shopping and wishlist',
    icon: 'check',
    color: '#7c5cff',
    platforms: ['android', 'web'],
    defaultForEveryone: true,
    nano: { tables: ['todos', 'chores', 'shopping_items', 'stores', 'wishlist_items', 'things_stock'], friends: 'own', buttonBottom: 150 },
  },
  {
    id: 'meals',
    name: 'Meals',
    blurb: 'Dishes, dinners, and what they cost',
    icon: 'chef',
    color: '#ff7a59',
    platforms: ['android', 'web'],
    defaultForEveryone: true,
    nano: { tables: ['dishes', 'meals', 'meal_templates'], friends: 'own', buttonBottom: 150 },
  },
  {
    id: 'owe',
    name: 'Owe & Owed',
    blurb: "Who owes you, and who you owe",
    icon: 'wallet',
    color: '#3fa96b',
    platforms: ['android', 'web'],
    nano: { tables: ['debts'], friends: 'own-read', buttonBottom: 96 },
  },
  {
    id: 'finance',
    name: 'Finance',
    blurb: 'Chase and TD balances, every charge, and alerts',
    icon: 'bank',
    color: '#1f8a66',
    platforms: ['android', 'web'],
    // The owners' alone (the database refuses anyone else, grants or not),
    // never for a friend's request to Nano, and no launcher notifications:
    // Nano tells Avi herself. It shows money and never moves any.
    ownersOnly: true,
    silent: true,
    nano: {
      tables: ['fin_accounts', 'fin_transactions', 'fin_alerts', 'fin_alert_seen', 'fin_settings'],
      friends: 'never',
      buttonBottom: 96,
      inHeader: true,
    },
  },
  {
    id: 'inventory',
    name: 'Inventory',
    blurb: 'What we bought, its paperwork and spare parts',
    icon: 'box',
    color: '#c27c2c',
    platforms: ['android', 'web'],
    // Not for everyone by default: what the household owns and what it paid
    // is the owners' to share.

    nano: { tables: ['inventory_items'], friends: 'own', buttonBottom: 96 },
  },
  {
    id: 'watched',
    // A working title — the name is display-only, so it can change any time.
    // The id is the permanent key (see above) and stays 'watched'.
    name: 'Watched',
    blurb: 'Our shelves, the lineup, and how we rated it',
    icon: 'tv',
    logo: WatchedLogo,
    color: '#f8c534',
    platforms: ['android', 'web'],
    // Not for everyone by default: what two people watch, and what they
    // thought of it, is theirs.

    nano: { tables: ['watch_shows', 'watch_seasons', 'watch_ratings', 'watch_views', 'watch_settings'], friends: 'own', buttonBottom: 96 },
  },
  {
    id: 'encyclopedia',
    name: 'A&J Encyclopedia',
    blurb: 'The words only the two of you use',
    icon: 'book',
    color: '#7c2f3a',
    platforms: ['android', 'web'],
    // Not for everyone by default: a private vocabulary is exactly the kind
    // of personal history the comment on `defaultForEveryone` is about.

    nano: { tables: ['lexicon_entries'], friends: 'never', buttonBottom: 96 },
  },
  {
    id: 'medschool',
    name: 'Med School 2028',
    blurb: 'MCAT, the committee file and every deadline to 2028',
    icon: 'cap',
    logo: MedSchoolLogo,
    color: '#2a7dff',
    platforms: ['android', 'web'],
    // One person's plan: granted to them, and shown to nobody else — not
    // even the other owner — unless they're granted it too.
    explicitGrant: true,
    nano: {
      tables: [
        'ms_settings', 'ms_tasks', 'ms_counters', 'ms_counter_logs', 'ms_eligibility', 'ms_letters',
        'ms_courses', 'ms_practice', 'ms_questions', 'ms_experiences', 'ms_experience_logs', 'ms_experience_steps',
      ],
      friends: 'never',
      buttonBottom: 96,
    },
  },
  {
    id: 'mikvah',
    // Discreet on purpose: each of them can rename the tile and change its
    // icon in the app (her settings, his view). Shown only where granted.
    name: 'Calendar',
    blurb: 'Dates and reminders',
    icon: 'calendar',
    color: '#5b6b8c',
    platforms: ['android', 'web'],
    explicitGrant: true,
    nano: {
      tables: [
        'mk_shared', 'mk_events', 'mk_settings', 'mk_trips', 'mk_memos', 'mk_contacts',
        'mk_source_notes', 'mk_partner', 'mk_reminders', 'mk_nano',
      ],
      friends: 'never',
      buttonBottom: 24,
      private: true,
    },
  },
]

export const APP_IDS = APPS.map((a) => a.id)

export const appById = (id: string): AppDef | undefined =>
  APPS.find((a) => a.id === id)

/** Display name for an app id, falling back to the raw id for stale rows. */
export const appName = (id: string): string => appById(id)?.name ?? id
