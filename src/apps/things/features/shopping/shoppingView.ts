import type { ShoppingItem, Store } from '@/data/types'
import { daysUntil } from '@/lib/deadline'

/**
 * Shopping as cards per store (approved Dec 14 design): a chip row to narrow
 * to one store, a card per store with what's left to buy and what was ticked
 * off today (struck through, with Undo), and "Anywhere" for items with no
 * store. Pure, with `now` injected.
 */

/** A chip's filter: every store, one store, or the items with no store. */
export type StoreFilter = 'all' | 'anywhere' | string

export interface StoreCard {
  /** null is the no-store card. */
  store: Store | null
  open: ShoppingItem[]
  /** Ticked off today: still shown in the card so a slip can be undone. */
  gotToday: ShoppingItem[]
}

/** Urgent first; otherwise in the order they went on the list, as a list on paper reads. */
const byUrgencyThenNewest = (a: ShoppingItem, b: ShoppingItem) => b.urgency - a.urgency || a.sort_order - b.sort_order

export function shoppingCards(items: ShoppingItem[], stores: Store[], filter: StoreFilter, now: Date): StoreCard[] {
  const known = new Set(stores.map((s) => s.id))
  const keyOf = (i: ShoppingItem) => (i.store_id && known.has(i.store_id) ? i.store_id : null)
  const today = (i: ShoppingItem) => i.is_done && !!i.completed_at && daysUntil(i.completed_at, now) === 0

  const cards: StoreCard[] = [...stores]
    .sort((a, b) => Number(a.is_online) - Number(b.is_online) || a.sort_order - b.sort_order)
    .map((store) => ({
      store,
      open: items.filter((i) => !i.is_done && keyOf(i) === store.id).sort(byUrgencyThenNewest),
      gotToday: items.filter((i) => today(i) && keyOf(i) === store.id).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')),
    }))
  cards.push({
    store: null,
    open: items.filter((i) => !i.is_done && keyOf(i) === null).sort(byUrgencyThenNewest),
    gotToday: items.filter((i) => today(i) && keyOf(i) === null),
  })

  return cards
    .filter((c) => c.open.length > 0 || c.gotToday.length > 0)
    .filter((c) => filter === 'all' || (filter === 'anywhere' ? c.store === null : c.store?.id === filter))
}

export interface StoreChip {
  filter: StoreFilter
  label: string
  count: number
  /** Drawn dashed: the no-store chip. */
  loose: boolean
}

/** The chip row: All, then each store with something open, then Anywhere. */
export function storeChips(items: ShoppingItem[], stores: Store[]): StoreChip[] {
  const open = items.filter((i) => !i.is_done)
  const known = new Set(stores.map((s) => s.id))
  const chips: StoreChip[] = [{ filter: 'all', label: 'All', count: open.length, loose: false }]
  for (const s of [...stores].sort((a, b) => Number(a.is_online) - Number(b.is_online) || a.sort_order - b.sort_order)) {
    const count = open.filter((i) => i.store_id === s.id).length
    if (count > 0) chips.push({ filter: s.id, label: s.name, count, loose: false })
  }
  const loose = open.filter((i) => !i.store_id || !known.has(i.store_id)).length
  if (loose > 0) chips.push({ filter: 'anywhere', label: 'Anywhere', count: loose, loose: true })
  return chips
}

/**
 * "2 avocados" → quantity "2", title "avocados"; "1 gal milk" → "1 gal",
 * "milk". Only a leading number (and a unit word right after it) is taken;
 * anything else is all title.
 */
const UNITS = 'x|lb|lbs|oz|kg|g|gal|gallons?|l|liters?|litres?|dozen|doz|pack|packs|bags?|cans?|bottles?|boxes?|jars?|loaf|loaves|bunch(?:es)?|cartons?|rolls?'
const LEADING_QTY = new RegExp(`^(\\d+(?:[./]\\d+)?\\s*(?:${UNITS})?)\\s+(?:of\\s+)?(.+)$`, 'i')

export function splitQuantity(text: string): { title: string; quantity: string | null } {
  const t = text.trim()
  const m = t.match(LEADING_QTY)
  if (!m) return { title: t, quantity: null }
  const title = m[2].trim()
  return { title: title[0].toUpperCase() + title.slice(1), quantity: m[1].trim() }
}

/** A quantity that reads as a count or measure gets the chip; a note ("A19 warm") stays plain. */
export const isCountish = (quantity: string): boolean => /^\d/.test(quantity.trim()) && quantity.trim().length <= 10

/** What fits on the store button in the add bar: "Corner Market" → "CM", "Joe's" → "Joe's". */
export function storeShort(name: string): string {
  const n = name.trim()
  if (n.length <= 7) return n
  const words = n.split(/\s+/)
  if (words.length === 1) return n.slice(0, 6)
  const initials = words.map((w) => w[0]?.toUpperCase() ?? '').join('')
  return /'s$/i.test(n) ? `${initials}'s` : initials
}
