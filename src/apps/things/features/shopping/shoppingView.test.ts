import { describe, expect, it } from 'vitest'
import { buildSampleDb } from '@/preview/sampleData'
import type { ShoppingItem, Store } from '@/data/types'
import { isCountish, shoppingCards, splitQuantity, storeChips, storeShort } from './shoppingView'

const NOW = new Date(2026, 0, 4, 18, 30)
const db = buildSampleDb(NOW)
const items = db.shopping_items as ShoppingItem[]
const stores = db.stores as Store[]

describe('storeChips', () => {
  it('offers All, each store with something open, and Anywhere', () => {
    expect(storeChips(items, stores).map((c) => `${c.label} ${c.count}`)).toEqual(['All 8', 'Corner Market 4', 'Mega Mart 3', 'Anywhere 1'])
    expect(storeChips(items, stores).at(-1)?.loose).toBe(true)
  })
})

describe('shoppingCards', () => {
  it('makes a card per store, with today’s ticked-off items kept for Undo', () => {
    const cards = shoppingCards(items, stores, 'all', NOW)
    expect(cards.map((c) => c.store?.name ?? 'Anywhere')).toEqual(['Corner Market', 'Mega Mart', 'Anywhere'])
    expect(cards[0].open.map((i) => i.title)).toContain('Milk')
    expect(cards[0].gotToday.map((i) => i.title)).toEqual(['Olive oil'])
  })

  it('narrows to the chosen chip', () => {
    expect(shoppingCards(items, stores, stores[1].id, NOW).map((c) => c.store?.name)).toEqual(['Mega Mart'])
    expect(shoppingCards(items, stores, 'anywhere', NOW).map((c) => c.store)).toEqual([null])
  })

  it('drops yesterday’s ticked-off items from the cards', () => {
    const old = items.map((i) => (i.is_done ? { ...i, completed_at: new Date(2026, 0, 2).toISOString() } : i))
    expect(shoppingCards(old, stores, 'all', NOW)[0].gotToday).toEqual([])
  })
})

describe('splitQuantity', () => {
  it('takes a leading count or measure off the title', () => {
    expect(splitQuantity('2 avocados')).toEqual({ title: 'Avocados', quantity: '2' })
    expect(splitQuantity('1 gal milk')).toEqual({ title: 'Milk', quantity: '1 gal' })
    expect(splitQuantity('3 cans of beans')).toEqual({ title: 'Beans', quantity: '3 cans' })
  })
  it('leaves everything else alone', () => {
    expect(splitQuantity('coffee beans')).toEqual({ title: 'coffee beans', quantity: null })
    expect(splitQuantity('7up')).toEqual({ title: '7up', quantity: null })
  })
})

describe('isCountish and storeShort', () => {
  it('chips counts, not notes', () => {
    expect(isCountish('1 dozen')).toBe(true)
    expect(isCountish('A19 warm')).toBe(false)
  })
  it('shortens store names for the add bar', () => {
    expect(storeShort('Corner Market')).toBe('CM')
    expect(storeShort("Big Joe's")).toBe("BJ's")
    expect(storeShort("Trader Joe's")).toBe("TJ's")
    expect(storeShort('Costco')).toBe('Costco')
  })
})

describe('order inside a card', () => {
  it('reads in the order things went on the list', () => {
    const cards = shoppingCards(items, stores, 'all', NOW)
    expect(cards[0].open.map((i) => i.title)).toEqual(['Milk', 'Eggs', 'Bananas', 'Coffee beans'])
  })
})
