import { parseCommand } from '../../supabase/functions/add/parse'
import { parseRecurrence, parseWhen, type SpokenRecurrence } from '../../supabase/functions/add/when'

/**
 * The home screen's one line: "milk to shopping", "Sam owes me 20",
 * "dentist friday".
 *
 * The list and store wording is the voice endpoint's own parser
 * (supabase/functions/add/parse.ts), so a phrase means the same typed here as
 * spoken to a shortcut. The two things that parser has no notion of are added
 * here: money ("Sam owes me 20", "we owe Dana 15 for gas") goes to Owe & Owed,
 * and a trailing day on a to-do ("dentist friday", "call back in 3 days")
 * becomes its deadline — using the same deliberately small date matcher, so
 * anything it doesn't confidently understand stays in the title.
 */

export type QuickAdd =
  | { kind: 'debt'; direction: 'owed_to_us' | 'we_owe'; name: string; cents: number; reason: string | null }
  | { kind: 'todos'; title: string; urgency: number; dueAt: string | null }
  | { kind: 'shopping_items'; title: string; urgency: number; store: string | null }
  | { kind: 'chores'; title: string; urgency: number; recurrence: SpokenRecurrence | null }
  | { kind: 'wishlist_items'; title: string }

const AMOUNT = String.raw`\$?(\d{1,6}(?:\.\d{1,2})?)\s*(?:dollars|bucks)?`
const REASON = String.raw`(?:\s+(?:for|—|-)\s+(.+))?`
const OWES_US = new RegExp(String.raw`^(.+?)\s+owes\s+(?:me|us)\s+${AMOUNT}${REASON}$`, 'i')
const WE_OWE = new RegExp(String.raw`^(?:i|we)\s+owe\s+(.+?)\s+${AMOUNT}${REASON}$`, 'i')

const cents = (amount: string) => Math.round(parseFloat(amount) * 100)
const tidy = (s: string) => s.trim().replace(/\s+/g, ' ').replace(/[.!]+$/, '')
const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s)

/** Peel the longest trailing phrase (up to 4 words) that `match` accepts. */
function trailing<T>(text: string, match: (phrase: string) => T | null): { head: string; value: T } | null {
  const words = text.trim().split(/\s+/)
  for (let n = Math.min(4, words.length - 1); n >= 1; n--) {
    const phrase = words.slice(-n).join(' ').replace(/^by\s+/i, '')
    const value = match(phrase)
    if (value !== null) return { head: words.slice(0, -n).join(' '), value }
  }
  return null
}

/*
  The voice parser's own urgent words (supabase/functions/add/parse.ts), for
  the add rows that take their list from the tab they're on (Shopping): the
  words make it urgent and leave the title, the same as spoken.
*/
const URGENT_WORDS = /\b(?:urgent|urgently|asap|right away|important)\b/gi

/** "milk asap" → { title: 'milk', urgent: true }. Anything else comes back as it was. */
export function urgentWords(text: string): { title: string; urgent: boolean } {
  URGENT_WORDS.lastIndex = 0
  if (!URGENT_WORDS.test(text)) {
    URGENT_WORDS.lastIndex = 0
    return { title: text, urgent: false }
  }
  URGENT_WORDS.lastIndex = 0
  const title = text.replace(URGENT_WORDS, ' ').replace(/\s+/g, ' ').trim().replace(/^[,;:.!-]+\s*/, '').replace(/\s*[,;:.!?-]+$/, '').trim()
  URGENT_WORDS.lastIndex = 0
  return { title: title || text, urgent: true }
}

export function parseQuickAdd(
  raw: string,
  opts: { stores?: string[]; people?: { slug: string; name: string }[]; now?: Date } = {},
): QuickAdd | null {
  const text = tidy(raw)
  if (!text) return null

  const owesUs = text.match(OWES_US)
  if (owesUs && cents(owesUs[2]) > 0) {
    return { kind: 'debt', direction: 'owed_to_us', name: capitalise(tidy(owesUs[1])), cents: cents(owesUs[2]), reason: owesUs[3] ? tidy(owesUs[3]) : null }
  }
  const weOwe = text.match(WE_OWE)
  if (weOwe && cents(weOwe[2]) > 0) {
    return { kind: 'debt', direction: 'we_owe', name: capitalise(tidy(weOwe[1])), cents: cents(weOwe[2]), reason: weOwe[3] ? tidy(weOwe[3]) : null }
  }

  const parsed = parseCommand(text, null, null, opts.stores ?? [], opts.people ?? [])
  if (!parsed) return null

  switch (parsed.list) {
    case 'shopping_items':
      return { kind: 'shopping_items', title: parsed.title, urgency: parsed.urgency, store: parsed.store }
    case 'wishlist_items':
      return { kind: 'wishlist_items', title: parsed.title }
    case 'chores': {
      const rec = trailing(parsed.title, (p) => parseRecurrence(p))
      return {
        kind: 'chores',
        title: rec && rec.head ? capitalise(rec.head) : parsed.title,
        urgency: parsed.urgency,
        recurrence: rec ? rec.value : null,
      }
    }
    default: {
      const when = trailing(parsed.title, (p) => parseWhen(p, opts.now ?? new Date()))
      if (when && when.head) return { kind: 'todos', title: capitalise(when.head), urgency: parsed.urgency, dueAt: when.value }
      return { kind: 'todos', title: parsed.title, urgency: parsed.urgency, dueAt: null }
    }
  }
}

/** Where it went, for the confirmation. */
export function describeQuickAdd(q: QuickAdd): string {
  switch (q.kind) {
    case 'debt':
      return q.direction === 'owed_to_us'
        ? `${q.name} owes you $${(q.cents / 100).toFixed(2)}`
        : `You owe ${q.name} $${(q.cents / 100).toFixed(2)}`
    case 'todos':
      return `“${q.title}” added to To-do`
    case 'shopping_items':
      return `“${q.title}” added to Shopping${q.store ? ` · ${q.store}` : ''}`
    case 'chores':
      return `“${q.title}” added to Chores`
    case 'wishlist_items':
      return `“${q.title}” added to the Wishlist`
  }
}
