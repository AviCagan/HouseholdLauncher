import { Capacitor, registerPlugin } from '@capacitor/core'
import { Haptics, ImpactStyle } from '@capacitor/haptics'

/**
 * The vault door's haptics.
 *
 * The door wants more than the app's usual taps: a low rumble that follows the
 * wheel while it turns, and heavy thuds as each pair of bolts lets go. The
 * Android app has its own small plugin for that (VaultHapticsPlugin.java):
 * Android's built-in "thud" and "click" effects where the phone has them, and
 * vibration with a strength level everywhere else. A copy of the app from
 * before the plugin falls back to @capacitor/haptics, and a browser to
 * navigator.vibrate, which is coarser but keeps the same rhythm.
 */

export type VaultHit =
  | 'touch' // a finger lands on the reader
  | 'confirm' // the fingerprint is accepted
  | 'fail' // let go before the scan finished
  | 'boltIn' // a pair of bolts lets go: the big thud
  | 'boltOut' // a pair of bolts locks again
  | 'unlock' // the last pair: the door is free
  | 'swing' // the door starts to move
  | 'doorStop' // the door hits its stop
  | 'wound' // the wheel has wound back to the start

interface NativeVaultHaptics {
  play(options: { kind: VaultHit }): Promise<void>
  rumble(options: { level: number }): Promise<void>
  stop(): Promise<void>
}

const Native = registerPlugin<NativeVaultHaptics>('VaultHaptics')

/** How long each hit runs, in ms: the rumble waits for it rather than cutting it short. */
export const HIT_MS: Record<VaultHit, number> = {
  touch: 100,
  confirm: 160,
  fail: 160,
  boltIn: 260,
  boltOut: 120,
  unlock: 620,
  swing: 150,
  doorStop: 240,
  wound: 120,
}

/** The browser's version of each hit (navigator.vibrate patterns). */
export const WEB_PATTERN: Record<VaultHit, number[]> = {
  touch: [55],
  confirm: [0, 10, 24, 45, 34],
  fail: [35, 45, 35],
  boltIn: [0, 22, 150],
  boltOut: [0, 10, 60],
  unlock: [0, 20, 170, 70, 280],
  swing: [80],
  doorStop: [0, 10, 170],
  wound: [70],
}

/** The rumble's strength in a few steps, so it is only re-sent when it really changes. */
export const RUMBLE_STEPS = 6
export const rumbleStep = (level: number): number =>
  level <= 0 ? 0 : Math.max(1, Math.min(RUMBLE_STEPS, Math.round(level * RUMBLE_STEPS)))

export type Backend = 'native' | 'capacitor' | 'web' | 'none'

export interface VaultHaptics {
  backend: Backend
  hit(kind: VaultHit): void
  /** 0 stops it; up to 1. Safe to call every frame. */
  rumble(level: number): void
  stop(): void
}

interface Deps {
  backend: Backend
  native: NativeVaultHaptics
  capacitor: typeof Haptics
  vibrate: (pattern: number | number[]) => boolean
  now: () => number
}

export function chooseBackend(): Backend {
  if (Capacitor.isNativePlatform()) {
    return Capacitor.isPluginAvailable('VaultHaptics') ? 'native' : 'capacitor'
  }
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function' ? 'web' : 'none'
}

/** The real thing, for the door. `off`: the member turned haptics off in Settings. */
export function vaultHaptics(off = false): VaultHaptics {
  return makeVaultHaptics({
    backend: off ? 'none' : chooseBackend(),
    native: Native,
    capacitor: Haptics,
    vibrate: (p) => {
      try {
        return navigator.vibrate(p)
      } catch {
        return false
      }
    },
    now: () => performance.now(),
  })
}

/** Split out so the tests can drive it with stand-ins. */
export function makeVaultHaptics(d: Deps): VaultHaptics {
  let quietUntil = 0 // a hit is playing: the rumble waits
  let sentStep = 0 // the rumble step last sent (0: none playing)
  let lastWebPulse = 0
  let lastCapPulse = 0
  const swallow = (p: Promise<unknown>) => void p.catch(() => {})

  const hit = (kind: VaultHit) => {
    quietUntil = d.now() + HIT_MS[kind]
    sentStep = 0 // whatever was rumbling is replaced; it resumes after the hit
    switch (d.backend) {
      case 'native':
        swallow(d.native.play({ kind }))
        break
      case 'capacitor': {
        const heavy = kind === 'boltIn' || kind === 'unlock' || kind === 'doorStop'
        const style = heavy ? ImpactStyle.Heavy : kind === 'boltOut' || kind === 'wound' ? ImpactStyle.Medium : ImpactStyle.Light
        swallow(d.capacitor.impact({ style }))
        if (kind === 'unlock') setTimeout(() => swallow(d.capacitor.impact({ style: ImpactStyle.Heavy })), 190)
        break
      }
      case 'web':
        d.vibrate(WEB_PATTERN[kind])
        break
    }
  }

  const rumble = (level: number) => {
    if (d.backend === 'none') return
    const now = d.now()
    if (now < quietUntil) return
    const step = rumbleStep(level)
    switch (d.backend) {
      case 'native':
        if (step === sentStep) return
        sentStep = step
        swallow(step === 0 ? d.native.stop() : d.native.rumble({ level: step / RUMBLE_STEPS }))
        return
      case 'capacitor':
        // One-shot pulses only: short, a little longer the faster it turns.
        if (step === 0 || now - lastCapPulse < 120) return
        lastCapPulse = now
        swallow(d.capacitor.vibrate({ duration: 12 + step * 5 }))
        return
      case 'web': {
        if (step === 0) {
          if (sentStep !== 0) d.vibrate(0)
          sentStep = 0
          return
        }
        if (step === sentStep && now - lastWebPulse < 170) return
        lastWebPulse = now
        sentStep = step
        const lv = step / RUMBLE_STEPS
        const on = Math.round(9 + lv * 10)
        const off = Math.round(32 - lv * 20)
        const pattern: number[] = []
        for (let t = 0; t < 280; t += on + off) pattern.push(on, off)
        d.vibrate(pattern)
        return
      }
    }
  }

  const stop = () => {
    quietUntil = 0
    sentStep = 0
    if (d.backend === 'native') swallow(d.native.stop())
    else if (d.backend === 'web') d.vibrate(0)
  }

  return { backend: d.backend, hit, rumble, stop }
}
