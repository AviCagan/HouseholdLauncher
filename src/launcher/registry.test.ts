import { describe, expect, it } from 'vitest'
import { APPS } from './registry'
import { memberCanUse } from '@/store/useMember'

describe('the home screen’s default order', () => {
  it('is Things, Meals, Owe & Owed, Finance, Inventory, Watched, the Encyclopedia, Med School, the calendar', () => {
    expect(APPS.map((a) => a.id)).toEqual(['things', 'meals', 'owe', 'finance', 'inventory', 'watched', 'encyclopedia', 'medschool', 'mikvah'])
  })

  it("keeps Finance the owners' alone, and out of the notification settings", () => {
    const finance = APPS.find((a) => a.id === 'finance')!
    expect(finance.defaultForEveryone).toBeFalsy()
    expect(finance.ownersOnly).toBe(true)
    expect(finance.silent).toBe(true)
    expect(finance.nano.friends).toBe('never')
  })
})

describe('who may open an owners-only app', () => {
  const grant = (profile_id: string) => [{ profile_id, app_id: 'finance', granted: true }]
  it('is every owner, and nobody else, whatever the grants say', () => {
    expect(memberCanUse({ id: 'o1', role: 'owner' }, 'finance', [])).toBe(true)
    expect(memberCanUse({ id: 'm1', role: 'member' }, 'finance', grant('m1'))).toBe(false)
    expect(memberCanUse({ id: 'g1', role: 'guest' }, 'finance', grant('g1'))).toBe(false)
    // A pre-launcher profile (no role) is one of the two owners.
    expect(memberCanUse({ id: 'x1', role: undefined }, 'finance', [])).toBe(true)
  })
})
