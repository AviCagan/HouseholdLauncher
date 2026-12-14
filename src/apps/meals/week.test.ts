import { describe, expect, it } from 'vitest'
import { buildSampleDb } from '@/preview/sampleData'
import type { Dish, Meal, ShoppingItem } from '@/data/types'
import { nextWeek, planPrompt, thisWeek, tonight, weekLine } from './week'

const SUNDAY = new Date(2026, 0, 4, 18, 30)
const db = buildSampleDb(SUNDAY)
const meals = db.meals as Meal[]
const dishes = db.dishes as Dish[]

describe('thisWeek', () => {
  const week = thisWeek(meals, dishes, SUNDAY)
  it('runs from today to Saturday', () => {
    expect(week.map((n) => n.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
  it('prices each dinner from its dishes, and marks a template meal', () => {
    expect(week[0].price).toBe('$18')
    expect(week[1].price).toBe('$9')
    expect(week[5].meal?.name).toBe('Shabbat dinner')
    expect(week[5].price).toBe('template')
    expect(week[3].meal).toBeNull()
  })
  it('is shorter later in the week', () => {
    expect(thisWeek(meals, dishes, new Date(2026, 0, 8))).toHaveLength(3)
  })
  it('sums up like the design', () => {
    expect(weekLine(week)).toBe('5 of 7 dinners planned · about $57')
  })
  it('has the next whole week after it', () => {
    expect(nextWeek(meals, dishes, SUNDAY).map((n) => n.weekday)).toEqual([0, 1, 2, 3, 4, 5, 6])
  })
})

describe('tonight', () => {
  const week = thisWeek(meals, dishes, SUNDAY)
  it('sets the main dish apart, the rest "with …"', () => {
    const t = tonight(week, dishes, [])!
    expect(t.title).toBe('Lemon chicken')
    expect(t.sides).toBe('with roasted potatoes')
  })
  it('leaves out what is already on the list or in the house', () => {
    const listed = [{ title: 'Lemons', is_done: false } as ShoppingItem]
    const t = tonight(week, dishes, listed, [{ name: 'Garlic', on_hand: 3 }])!
    expect(t.missing).not.toContain('Lemons')
    expect(t.missing).not.toContain('Garlic')
    expect(t.missing).toContain('Fresh thyme')
  })
  it('is null with nothing planned tonight', () => {
    expect(tonight(thisWeek([], [], SUNDAY), [], [])).toBeNull()
  })
})

it('planPrompt', () => {
  expect(planPrompt(3)).toBe('+ Plan Wednesday')
  expect(planPrompt(6)).toBe('+ Leftovers or plan')
})
