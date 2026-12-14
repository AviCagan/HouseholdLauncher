import { describe, expect, it } from 'vitest'
import { calculate, cycleAt, hebcalZmanim, statusAt, zonedTime, CHABAD, type MkEvent, type Place } from './engine'
import { legend, nightName, onahWhen, slotState, stripNumber, todaysSlots, weekStrip } from './todayView'

// The same made-up cycle the engine's own tests use, in a sample city.
const CITY: Place = { name: 'Example city', lat: 40.7128, lng: -74.006, tz: 'America/New_York' }
const z = hebcalZmanim(CITY)
const at = (day: string, hh: number, mm: number) => zonedTime(day, hh, mm, CITY.tz)
const s = { ...CHABAD, chodeshInPeriod: 'drop' as const }
let seq = 0
const ev = (kind: MkEvent['kind'], t: number, extra: Partial<MkEvent> = {}): MkEvent => ({ id: `t${++seq}`, kind, at: t, ...extra })
const events = [
  ev('flow', at('2026-11-22', 10, 0)),
  ev('hefsek', z.times('2026-11-26').shkiah! - 25 * 60_000, { result: 'clean' }),
  ev('moch', at('2026-11-26', 19, 30), { result: 'clean' }),
  // Both checks on days 1 to 3, and this morning's (day 4).
  ...['2026-11-27', '2026-11-28', '2026-11-29'].flatMap((d) => [
    ev('bedikah', at(d, 9, 0), { result: 'clean', data: { slot: 'morning' } }),
    ev('bedikah', at(d, 15, 30), { result: 'clean', data: { slot: 'afternoon' } }),
  ]),
  ev('bedikah', at('2026-11-30', 9, 0), { result: 'clean', data: { slot: 'morning' } }),
]
const now = at('2026-11-30', 12, 0)
const result = calculate({ events, settings: s, zmanim: z, now })

describe('weekStrip', () => {
  const strip = weekStrip(result, now, z, s)

  it('is seven Hebrew dates from today, each with its night and day', () => {
    expect(strip).toHaveLength(7)
    expect(strip[0].today).toBe(true)
    expect(strip[0].weekday).toBe('MON')
    expect(strip.map((d) => d.abs)).toEqual(strip.map((_, i) => strip[0].abs + i))
  })

  it('agrees with the engine at every half', () => {
    expect(strip[0].day.kind).toBe(statusAt(result, now, z, s).kind)
    expect(strip[0].day.kind).toBe('counting')
    expect(stripNumber(strip[0])).toBe(4)
  })

  it('draws day 7 as counting, then the night of immersion as mikvah night', () => {
    expect(strip.slice(0, 4).map(stripNumber)).toEqual([4, 5, 6, 7])
    expect(strip[3].day.kind).toBe('counting')
    expect(strip[4].night.kind).toBe('mikvah')
    expect(legend(strip)).toEqual(expect.arrayContaining(['counting', 'mikvah']))
  })
})

describe('the bedikot card', () => {
  it('has today’s two checks, morning first, this morning’s logged', () => {
    const cyc = cycleAt(result, now)
    const slots = todaysSlots(cyc, statusAt(result, now, z, s).day)
    expect(slots.map((x) => x.part)).toEqual(['morning', 'afternoon'])
    expect(slots.every((x) => x.day === 4)).toBe(true)
    expect(slotState(slots[0], now)).toBe('clean')
    expect(slotState(slots[1], now)).not.toBe('clean')
  })
  it('names each check’s state', () => {
    const base = { day: 1, part: 'morning' as const, abs: 0, opens: 100, closes: 200, eventId: null }
    expect(slotState({ ...base, result: 'clean' }, 150)).toBe('clean')
    expect(slotState({ ...base, result: null }, 150)).toBe('open')
    expect(slotState({ ...base, result: null }, 50)).toBe('later')
    expect(slotState({ ...base, result: null }, 250)).toBe('missed')
    expect(slotState({ ...base, result: 'question' }, 250)).toBe('other')
  })
})

describe('labels', () => {
  it('names a night by the evening it begins', () => {
    const cyc = cycleAt(result, now)!
    expect(nightName(cyc.mikvah!.abs)).toMatch(/^(Sun|Mon|Tues|Wednes|Thurs|Fri|Satur)day night$/)
  })
  it('says when an onah begins', () => {
    expect(onahWhen(at('2027-01-07', 18, 0), 'night', CITY.tz)).toBe('Thu, Jan 7 · night')
  })
})
