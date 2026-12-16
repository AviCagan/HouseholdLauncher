import { describe, expect, it, vi } from 'vitest'
import { HIT_MS, makeVaultHaptics, rumbleStep, RUMBLE_STEPS, WEB_PATTERN, type Backend, type VaultHit } from './haptics'

function rig(backend: Backend) {
  let t = 1000
  const native = { play: vi.fn(() => Promise.resolve()), rumble: vi.fn(() => Promise.resolve()), stop: vi.fn(() => Promise.resolve()) }
  const capacitor = { impact: vi.fn(() => Promise.resolve()), vibrate: vi.fn(() => Promise.resolve()) }
  const vibrate = vi.fn(() => true)
  const h = makeVaultHaptics({
    backend,
    native,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    capacitor: capacitor as any,
    vibrate,
    now: () => t,
  })
  return { h, native, capacitor, vibrate, advance: (ms: number) => (t += ms) }
}

describe('the vault door haptics', () => {
  it('sends each hit to the native plugin by name', () => {
    const { h, native } = rig('native')
    for (const kind of Object.keys(HIT_MS) as VaultHit[]) h.hit(kind)
    expect(native.play.mock.calls.map((c) => (c as unknown as [{ kind: string }])[0].kind)).toEqual(Object.keys(HIT_MS))
  })

  it('re-sends the rumble only when its strength changes', () => {
    const { h, native, advance } = rig('native')
    for (let i = 0; i < 30; i++) {
      h.rumble(0.34)
      advance(16)
    }
    expect(native.rumble).toHaveBeenCalledTimes(1)
    h.rumble(0.9)
    expect(native.rumble).toHaveBeenCalledTimes(2)
    h.rumble(0)
    expect(native.stop).toHaveBeenCalledTimes(1)
    h.rumble(0)
    expect(native.stop).toHaveBeenCalledTimes(1)
  })

  it('lets a thud play out, then picks the rumble up again', () => {
    const { h, native, advance } = rig('native')
    h.rumble(0.5)
    h.hit('boltIn')
    h.rumble(0.5)
    expect(native.rumble).toHaveBeenCalledTimes(1) // quiet while the thud plays
    advance(HIT_MS.boltIn + 1)
    h.rumble(0.5)
    expect(native.rumble).toHaveBeenCalledTimes(2) // same strength, sent again
  })

  it('falls back to the haptics plugin on a copy of the app from before its own plugin', () => {
    const { h, capacitor, advance } = rig('capacitor')
    h.hit('unlock')
    h.hit('touch')
    expect(capacitor.impact).toHaveBeenCalledTimes(2)
    advance(HIT_MS.touch + 1)
    h.rumble(0.5)
    advance(50)
    h.rumble(0.5) // too soon for another pulse
    advance(130)
    h.rumble(0.5)
    expect(capacitor.vibrate).toHaveBeenCalledTimes(2)
  })

  it('uses vibration patterns in a browser', () => {
    const { h, vibrate, advance } = rig('web')
    h.hit('boltIn')
    expect(vibrate).toHaveBeenLastCalledWith(WEB_PATTERN.boltIn)
    advance(HIT_MS.boltIn + 1)
    h.rumble(0.6)
    const pattern = (vibrate.mock.calls.at(-1) as unknown as [number[]])[0]
    expect(Array.isArray(pattern) && pattern.length).toBeGreaterThan(4)
    h.rumble(0)
    expect(vibrate).toHaveBeenLastCalledWith(0)
  })

  it('does nothing at all with haptics off', () => {
    const { h, native, vibrate, capacitor } = rig('none')
    h.hit('unlock')
    h.rumble(1)
    h.stop()
    expect(native.play).not.toHaveBeenCalled()
    expect(vibrate).not.toHaveBeenCalled()
    expect(capacitor.impact).not.toHaveBeenCalled()
  })

  it('puts the rumble in a few steps, never zero while turning', () => {
    expect(rumbleStep(0)).toBe(0)
    expect(rumbleStep(0.01)).toBe(1)
    expect(rumbleStep(1)).toBe(RUMBLE_STEPS)
    expect(rumbleStep(7)).toBe(RUMBLE_STEPS)
  })
})
