import { describe, expect, it } from 'vitest'
import { buildSampleDb } from '@/preview/sampleData'
import type { Chore, Debt, Dish, InventoryItem, LexiconEntry, Meal, ShoppingItem, Todo, WatchShow } from '@/data/types'
import { homeGreeting, inventoryLine, oweTile, thingsTile, tonightLine, watchedLine, wordTile } from './homeTiles'

// A Sunday evening, local time.
const NOW = new Date(2026, 0, 4, 18, 30)
const db = buildSampleDb(NOW)

describe('homeGreeting', () => {
  it('names the day and the part of it', () => {
    expect(homeGreeting(NOW)).toBe('Sunday evening')
    expect(homeGreeting(new Date(2026, 0, 5, 8))).toBe('Monday morning')
    expect(homeGreeting(new Date(2026, 0, 5, 14))).toBe('Monday afternoon')
  })
})

describe('the Things tile', () => {
  const t = thingsTile(db.todos as Todo[], db.chores as Chore[], db.shopping_items as ShoppingItem[], NOW)

  it('leads with the next deadline still ahead', () => {
    expect(t.headline).toEqual({ title: 'Call the plumber about the drain', tail: 'is due tomorrow' })
  })

  it('counts open to-dos, ready chores, things to buy and what is overdue', () => {
    expect(t.todos).toBe(5)
    expect(t.toBuy).toBe(8)
    expect(t.overdue).toBe(1)
    expect(t.chores).toBeGreaterThan(0)
  })

  it('falls back to the overdue one when nothing is ahead', () => {
    const late = (db.todos as Todo[]).filter((x) => x.title === 'Renew car registration')
    expect(thingsTile(late, [], [], NOW).headline).toEqual({ title: 'Renew car registration', tail: 'is 2 days late' })
  })

  it('says nothing when there are no deadlines', () => {
    expect(thingsTile([], [], [], NOW).headline).toBeNull()
  })
})

describe('the Meals tile', () => {
  it('prints tonight as the menu would', () => {
    expect(tonightLine(db.meals as Meal[], db.dishes as Dish[], NOW)).toBe('Lemon chicken, roasted potatoes')
  })
  it('is empty when nothing is planned tonight', () => {
    expect(tonightLine([], [], NOW)).toBeNull()
  })
})

describe('the Owe tile', () => {
  it('shows what is owed to you, with what you owe beside it', () => {
    expect(oweTile(db.debts as Debt[])).toEqual({ big: '$60.50', tone: 'in', line: 'owed to you · you owe $85' })
  })
  it('switches to what you owe when nobody owes you', () => {
    const out = (db.debts as Debt[]).filter((d) => d.direction === 'we_owe')
    expect(oweTile(out)).toMatchObject({ big: '$85.00', tone: 'out' })
  })
  it('is all square with nothing open', () => {
    expect(oweTile([]).line).toBe('all square')
  })
})

describe('the Watched tile', () => {
  it('shows the next episode of the show being watched', () => {
    expect(watchedLine(db.watch_shows as WatchShow[])).toBe('ON NOW: S2 E4')
  })
  it('has something to say with nothing on', () => {
    expect(watchedLine([])).toBe('NOTHING ON')
  })
})

describe('the Inventory tile', () => {
  it('warns about the warranty running out soonest', () => {
    expect(inventoryLine(db.inventory_items as InventoryItem[], NOW)).toBe('Vacuum warranty ends in 3 weeks')
  })
  it('counts the shelf otherwise', () => {
    expect(inventoryLine([], NOW)).toBe('Nothing on the shelf yet')
  })
})

describe('the Encyclopedia tile', () => {
  it('shows a word of the day with its part of speech', () => {
    const w = wordTile(db.lexicon_entries as LexiconEntry[], NOW)!
    expect(w.term).toBeTruthy()
    expect(w.pos).toMatch(/\.$/)
  })
})
