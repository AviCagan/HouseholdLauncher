import type { ComponentType } from 'react'

/**
 * Every app's code, loaded on demand and kept once loaded.
 *
 * Each app is its own chunk, so the first load is the launcher alone and an
 * app costs nothing until someone is about to open it. "About to" is the
 * point: the home screen asks for the code of every tile it shows as soon as
 * the phone is idle, and again on the press of a tile (pointerdown), which is
 * 60–120 ms before the tap lands. By the time the app is wanted its code is
 * almost always already here, and AppHost renders it without suspending.
 *
 * The loaded component is kept in a plain map rather than left to React.lazy:
 * lazy() suspends for a microtask on first render even when its promise has
 * already settled, which is a one-frame blank exactly where this exists to
 * avoid one. `peekApp` lets the host render synchronously whenever the code
 * is in.
 */

type Loader = () => Promise<ComponentType>

const LOADERS: Record<string, Loader> = {
  things: () => import('@/apps/things/ThingsApp').then((m) => m.ThingsApp),
  meals: () => import('@/apps/meals/MealsApp').then((m) => m.MealsApp),
  owe: () => import('@/apps/owe/OweApp').then((m) => m.OweApp),
  finance: () => import('@/apps/finance/FinanceApp').then((m) => m.FinanceApp),
  encyclopedia: () => import('@/apps/encyclopedia/EncyclopediaApp').then((m) => m.EncyclopediaApp),
  watched: () => import('@/apps/watched/WatchedApp').then((m) => m.WatchedApp),
  inventory: () => import('@/apps/inventory/InventoryApp').then((m) => m.InventoryApp),
  medschool: () => import('@/apps/medschool/MedSchoolApp').then((m) => m.MedSchoolApp),
  mikvah: () => import('@/apps/mikvah/MikvahApp').then((m) => m.MikvahApp),
}

const loaded = new Map<string, ComponentType>()
const pending = new Map<string, Promise<ComponentType>>()

export const hasLoader = (appId: string): boolean => appId in LOADERS

/** The app's component if its code is already here, else undefined. */
export const peekApp = (appId: string): ComponentType | undefined => loaded.get(appId)

/** Load (once) and remember. A failed load is forgotten so the next try fetches again. */
export function loadApp(appId: string): Promise<ComponentType> {
  const done = loaded.get(appId)
  if (done) return Promise.resolve(done)
  const inFlight = pending.get(appId)
  if (inFlight) return inFlight
  const loader = LOADERS[appId]
  if (!loader) return Promise.reject(new Error(`No app called ${appId}`))
  const p = loader().then(
    (component) => {
      loaded.set(appId, component)
      pending.delete(appId)
      return component
    },
    (err) => {
      pending.delete(appId)
      throw err
    },
  )
  pending.set(appId, p)
  return p
}

/** Fire-and-forget: start fetching now, swallow failures (the real open retries). */
export function prefetchApp(appId: string): void {
  if (!hasLoader(appId) || loaded.has(appId)) return
  loadApp(appId).catch(() => {})
}

type IdleHandle = number
const requestIdle: (cb: () => void) => IdleHandle =
  typeof window !== 'undefined' && 'requestIdleCallback' in window
    ? (cb) => window.requestIdleCallback(cb, { timeout: 2000 })
    : (cb) => window.setTimeout(cb, 200) as unknown as IdleHandle
const cancelIdle: (h: IdleHandle) => void =
  typeof window !== 'undefined' && 'cancelIdleCallback' in window
    ? (h) => window.cancelIdleCallback(h)
    : (h) => window.clearTimeout(h)

/** Run `fn` when the main thread is idle, but not before `minDelay` ms. Returns a cancel. */
export function whenIdle(fn: () => void, minDelay = 0): () => void {
  let handle: IdleHandle | null = null
  const timer = window.setTimeout(() => {
    handle = requestIdle(fn)
  }, minDelay)
  return () => {
    window.clearTimeout(timer)
    if (handle !== null) cancelIdle(handle)
  }
}

/**
 * Fetch each app's code in turn, one per idle period, in the order given (the
 * home screen's order, so the top tiles come first). Returns a cancel.
 */
export function prefetchWhenIdle(appIds: string[]): () => void {
  const queue = appIds.filter((id) => hasLoader(id) && !loaded.has(id))
  let handle: IdleHandle | null = null
  let stopped = false
  const step = () => {
    handle = null
    const id = queue.shift()
    if (!id || stopped) return
    loadApp(id)
      .catch(() => {})
      .finally(() => {
        if (!stopped && queue.length) handle = requestIdle(step)
      })
  }
  // Not before the home screen has had a second to paint and settle.
  const start = window.setTimeout(() => {
    handle = requestIdle(step)
  }, 1000)
  return () => {
    stopped = true
    window.clearTimeout(start)
    if (handle !== null) cancelIdle(handle)
  }
}
