import { describe, expect, it } from 'vitest'
import { APPS } from './registry'

describe('the home screen’s default order', () => {
  it('is Things, Meals, Owe & Owed, Finance, Inventory, Watched, the Encyclopedia, Med School, the calendar', () => {
    expect(APPS.map((a) => a.id)).toEqual(['things', 'meals', 'owe', 'finance', 'inventory', 'watched', 'encyclopedia', 'medschool', 'mikvah'])
  })

  it('keeps Finance to the people granted it: never everyone by default', () => {
    const finance = APPS.find((a) => a.id === 'finance')!
    expect(finance.defaultForEveryone).toBeFalsy()
    expect(finance.nano.friends).toBe('never')
  })
})
