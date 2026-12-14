/**
 * Which apps stay mounted on a phone.
 *
 * Opening an app puts it at the front of a short most-recently-used list;
 * the list is what the phone shell keeps alive (hidden, state intact) while
 * you are elsewhere. Capped, because each live app is its own DOM tree and a
 * phone that has opened every app once should not carry all of them.
 *
 * `warm` apps are the first tiles on the home screen, built hidden in idle
 * time once their code is in, so even the first open of the day is a reveal
 * rather than a render. They don't push opened apps out of the list.
 */

export const MAX_ALIVE = 3
export const MAX_WARM = 2

/** The MRU list after opening `open` (null: nothing opened, list unchanged). */
export function nextAlive(alive: string[], open: string | null, max = MAX_ALIVE): string[] {
  if (!open) return alive
  if (alive[0] === open) return alive
  return [open, ...alive.filter((id) => id !== open)].slice(0, max)
}

/** Every app to keep mounted: the opened ones first, then the warm ones not already there. */
export function mountedApps(alive: string[], warm: string[]): string[] {
  const out = [...alive]
  for (const id of warm.slice(0, MAX_WARM)) if (!out.includes(id)) out.push(id)
  return out
}

/**
 * The order to render the mounted apps in: whatever order they were first
 * mounted in, new ones at the end. Reordering keyed children moves their DOM
 * nodes, which costs a re-layout and loses scroll positions, so the MRU order
 * never reaches the DOM.
 */
export function stableOrder(previous: string[], wanted: string[]): string[] {
  const keep = previous.filter((id) => wanted.includes(id))
  for (const id of wanted) if (!keep.includes(id)) keep.push(id)
  return keep
}

/**
 * Apps that are unmounted on leaving, exactly as before keep-alive: Med
 * School is left untouched this round, so it keeps its old lifecycle.
 */
export const NEVER_KEEP = new Set(['medschool'])

/** The mounted list with the never-kept apps removed unless they're on screen. */
export const withoutUnkept = (list: string[], current: string | null): string[] =>
  list.filter((id) => id === current || !NEVER_KEEP.has(id))
