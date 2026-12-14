import { civilOf, cycleAt, onahSpan, place, statusAt, type Cycle, type Result, type Settings, type Slot, type StatusKind, type Zmanim } from './engine'

/**
 * What the Today screen draws (approved Dec 14 design, Calendar-Today), from
 * the engine's own answers — nothing is worked out here that the engine
 * doesn't already say. Pure, given the calculation and the time.
 */

export interface StripHalf {
  kind: StatusKind
  /** The counting or waiting day, when the status has one. */
  day?: number
  /** An onat perishah covers this half. */
  onah: boolean
}

export interface StripDay {
  abs: number
  /** "MON" */
  weekday: string
  today: boolean
  /** The night that begins this Hebrew date — the top half, as drawn. */
  night: StripHalf
  day: StripHalf
}

const WD = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

function half(result: Result, abs: number, which: 'night' | 'day', z: Zmanim, s: Settings): StripHalf {
  const span = onahSpan({ abs, half: which }, z, s, false)
  if (!Number.isFinite(span.start) || !Number.isFinite(span.end)) return { kind: 'none', onah: false }
  const mid = (span.start + span.end) / 2
  const st = statusAt(result, mid, z, s)
  /*
    On the seventh clean day the engine already answers "mikvah" — its line
    is "Mikvah night is tonight". In a strip of days that would paint the
    seventh day as the night itself, so a half that falls before the night
    of immersion is drawn as what it is: counting, day 7.
  */
  if (st.kind === 'mikvah') {
    const c = cycleAt(result, mid)
    if (c?.hefsek && c.mikvah && abs < c.mikvah.abs) return { kind: 'counting', day: abs - c.hefsek.abs, onah: st.vestot.length > 0 }
  }
  return { kind: st.kind, day: st.day, onah: st.vestot.length > 0 }
}

/** Seven Hebrew dates from today: each one's night (on top) and day, as the engine has them. */
export function weekStrip(result: Result, now: number, z: Zmanim, s: Settings): StripDay[] {
  const todayAbs = place(now, z, s).onah.abs
  return Array.from({ length: 7 }, (_, i) => {
    const abs = todayAbs + i
    const [y, m, d] = civilOf(abs).split('-').map(Number)
    return {
      abs,
      weekday: WD[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()],
      today: i === 0,
      night: half(result, abs, 'night', z, s),
      day: half(result, abs, 'day', z, s),
    }
  })
}

/** The number drawn on a day: its counting day (or waiting day) when both halves agree on it. */
export function stripNumber(d: StripDay): number | null {
  const n = d.day.day ?? d.night.day
  if (n === undefined) return null
  if (d.day.kind !== 'counting' && d.day.kind !== 'waiting' && d.night.kind !== 'counting' && d.night.kind !== 'waiting') return null
  return n
}

/** Which statuses the strip shows this week, for the legend under it. */
export function legend(strip: StripDay[]): StatusKind[] {
  const order: StatusKind[] = ['waiting', 'counting', 'after_seven', 'mikvah', 'tehorah', 'none']
  const seen = new Set<StatusKind>()
  for (const d of strip) {
    seen.add(d.night.kind)
    seen.add(d.day.kind)
  }
  return order.filter((k) => seen.has(k) && !(k === 'after_seven' && seen.has('counting')))
}

/** Today's two bedikot, when today is one of the seven days. */
export function todaysSlots(cycle: Cycle | null, day: number | undefined): Slot[] {
  if (!cycle || day === undefined) return []
  return cycle.slots.filter((x) => x.day === day).sort((a, b) => (a.part === 'morning' ? -1 : 1) - (b.part === 'morning' ? -1 : 1))
}

export type SlotState = 'clean' | 'other' | 'open' | 'missed' | 'later'

export function slotState(slot: Slot, now: number): SlotState {
  if (slot.result === 'clean') return 'clean'
  if (slot.result) return 'other'
  if (now > slot.closes) return 'missed'
  if (now >= slot.opens) return 'open'
  return 'later'
}

/** "Thursday night" for a Hebrew date's night: named by the evening it begins. */
export function nightName(abs: number): string {
  const [y, m, d] = civilOf(abs - 1).split('-').map(Number)
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  return `${names[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()]} night`
}

/** "Thu, Jan 7 · night" — when an onah begins, where she is. */
export function onahWhen(start: number, halfOf: 'night' | 'day', tz: string): string {
  const label = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(start))
  return `${label} · ${halfOf}`
}
