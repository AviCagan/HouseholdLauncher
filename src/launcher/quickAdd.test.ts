import { describe, expect, it } from 'vitest'
import { parseCommand } from '../../supabase/functions/add/parse'
import { describeQuickAdd, parseQuickAdd, urgentWords } from './quickAdd'

const NOW = new Date(2026, 0, 4, 18, 30) // a Sunday
const opts = { stores: ['Corner Market', 'Mega Mart'], now: NOW }

describe('parseQuickAdd — the home screen line', () => {
  it('files "milk to shopping" on the shopping list', () => {
    expect(parseQuickAdd('milk to shopping', opts)).toMatchObject({ kind: 'shopping_items', title: 'Milk', store: null })
  })

  it('picks up a store by name', () => {
    expect(parseQuickAdd('eggs at corner market', opts)).toMatchObject({ kind: 'shopping_items', title: 'Eggs', store: 'Corner Market' })
  })

  it('reads "Sam owes me 20" as money owed to us', () => {
    expect(parseQuickAdd('Sam owes me 20', opts)).toEqual({ kind: 'debt', direction: 'owed_to_us', name: 'Sam', cents: 2000, reason: null })
  })

  it('reads "we owe dana $15.50 for gas" as money we owe, with the reason', () => {
    expect(parseQuickAdd('we owe dana $15.50 for gas', opts)).toEqual({ kind: 'debt', direction: 'we_owe', name: 'Dana', cents: 1550, reason: 'gas' })
  })

  it('turns a trailing day into a to-do deadline', () => {
    const q = parseQuickAdd('dentist friday', opts)
    expect(q).toMatchObject({ kind: 'todos', title: 'Dentist' })
    const due = new Date((q as { dueAt: string }).dueAt)
    expect(due.getDay()).toBe(5)
    expect(due.getDate()).toBe(9)
  })

  it('understands "in 3 days" and "by tomorrow"', () => {
    expect(parseQuickAdd('call the bank in 3 days', opts)).toMatchObject({ kind: 'todos', title: 'Call the bank' })
    expect(parseQuickAdd('send the forms by tomorrow', opts)).toMatchObject({ kind: 'todos', title: 'Send the forms' })
  })

  it('leaves a title alone when the end is not a day', () => {
    expect(parseQuickAdd('fix the wobbly chair', opts)).toEqual({ kind: 'todos', title: 'Fix the wobbly chair', urgency: 1, dueAt: null })
  })

  it('files wishes and chores', () => {
    expect(parseQuickAdd('cast iron pan to wishlist', opts)).toMatchObject({ kind: 'wishlist_items', title: 'Cast iron pan' })
    expect(parseQuickAdd('water the plants every 3 days to chores', opts)).toMatchObject({
      kind: 'chores',
      title: 'Water the plants',
      recurrence: { count: 3, unit: 'days' },
    })
  })

  it('ignores an empty line', () => {
    expect(parseQuickAdd('   ', opts)).toBeNull()
  })

  it('says where it went', () => {
    expect(describeQuickAdd({ kind: 'debt', direction: 'owed_to_us', name: 'Sam', cents: 2000, reason: null })).toBe('Sam owes you $20.00')
    expect(describeQuickAdd({ kind: 'shopping_items', title: 'Milk', urgency: 1, store: 'Corner Market' })).toBe('“Milk” added to Shopping · Corner Market')
  })
})

describe('urgentWords — the Shopping row’s "asap"', () => {
  it('makes an item urgent and takes the word out of its title', () => {
    expect(urgentWords('milk asap')).toEqual({ title: 'milk', urgent: true })
    expect(urgentWords('Urgent: batteries')).toEqual({ title: 'batteries', urgent: true })
    expect(urgentWords('2 avocados right away')).toEqual({ title: '2 avocados', urgent: true })
  })

  it('leaves everything else exactly as typed', () => {
    expect(urgentWords('Oat milk, the big one')).toEqual({ title: 'Oat milk, the big one', urgent: false })
    expect(urgentWords('importantly cheap')).toEqual({ title: 'importantly cheap', urgent: false })
  })

  it('agrees with the voice parser on which words are urgent', () => {
    for (const text of ['eggs urgent', 'eggs urgently', 'eggs asap', 'eggs right away', 'eggs important', 'eggs', 'eggs soon']) {
      expect(urgentWords(text).urgent).toBe(parseCommand(text, 'shopping')!.urgency === 2)
    }
  })

  it('can be called again and again (no regex state left behind)', () => {
    expect(urgentWords('a asap').urgent).toBe(true)
    expect(urgentWords('b asap').urgent).toBe(true)
    expect(urgentWords('c').urgent).toBe(false)
  })
})
