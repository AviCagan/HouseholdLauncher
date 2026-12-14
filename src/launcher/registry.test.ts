import { describe, expect, it } from 'vitest'
import { APPS } from './registry'

describe('the home screen’s default order', () => {
  it('is Things, Meals, Owe & Owed, Inventory, Watched, the Encyclopedia, Med School, the calendar', () => {
    expect(APPS.map((a) => a.id)).toEqual(['things', 'meals', 'owe', 'inventory', 'watched', 'encyclopedia', 'medschool', 'mikvah'])
  })
})
