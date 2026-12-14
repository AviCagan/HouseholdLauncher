import { describe, expect, it } from 'vitest'
import { MAX_ALIVE, MAX_WARM, mountedApps, nextAlive, stableOrder, withoutUnkept } from './alive'

describe('nextAlive — the apps kept mounted on a phone', () => {
  it('puts the opened app first and keeps the others', () => {
    expect(nextAlive(['meals', 'owe'], 'things')).toEqual(['things', 'meals', 'owe'])
  })

  it('moves an app already alive to the front instead of mounting it twice', () => {
    expect(nextAlive(['meals', 'things', 'owe'], 'things')).toEqual(['things', 'meals', 'owe'])
  })

  it('returns the same list when nothing changes, so React state is not touched', () => {
    const list = ['things', 'meals']
    expect(nextAlive(list, 'things')).toBe(list)
    expect(nextAlive(list, null)).toBe(list)
  })

  it('drops the least recently used app past the cap', () => {
    const full = ['a', 'b', 'c'].slice(0, MAX_ALIVE)
    const next = nextAlive(full, 'z')
    expect(next).toHaveLength(MAX_ALIVE)
    expect(next[0]).toBe('z')
    expect(next).not.toContain(full[full.length - 1])
  })
})

describe('mountedApps', () => {
  it('adds the warm apps (the first tiles) that are not already open', () => {
    expect(mountedApps(['owe'], ['things', 'owe', 'meals', 'watched'].slice(0, MAX_WARM))).toEqual(['owe', 'things'])
    expect(mountedApps([], ['things', 'meals', 'owe'])).toHaveLength(MAX_WARM)
  })
})

describe('stableOrder — DOM order never follows the MRU order', () => {
  it('keeps the order apps were first mounted in', () => {
    expect(stableOrder(['things', 'meals'], ['meals', 'things'])).toEqual(['things', 'meals'])
  })
  it('appends new apps and drops unmounted ones', () => {
    expect(stableOrder(['things', 'meals', 'owe'], ['owe', 'watched', 'things'])).toEqual(['things', 'owe', 'watched'])
  })
})

describe('withoutUnkept', () => {
  it('drops Med School once you leave it, keeping its old lifecycle', () => {
    expect(withoutUnkept(['medschool', 'things'], 'things')).toEqual(['things'])
    expect(withoutUnkept(['medschool', 'things'], 'medschool')).toEqual(['medschool', 'things'])
  })
})
