import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ShownContext, useShown } from './shown'

/**
 * Screens that stay alive while you are elsewhere.
 *
 * Leaving an app or a tab used to unmount it, and coming back built it again
 * from nothing: every row re-created, every row's entrance animation replayed,
 * scroll position gone, a half-typed add bar emptied. Here a screen is hidden
 * instead (display: none, inert, aria-hidden) and shown again with a style
 * change, not a render.
 *
 * Deliberately not React's <Activity>: hiding with it runs every effect's
 * cleanup and showing re-runs them all, which replays the rows' entrance
 * animations and, measured on a throttled phone profile, doubled the time to
 * go back home (≈540 ms against ≈270 ms) and to reopen an app. Screens that
 * need to know whether they're on screen read `useShown()` instead — the
 * Nano button's context and the Things walkthrough do.
 *
 * The only motion is a short entrance on the screen being shown — nothing
 * ever waits for the old one to leave, so a second tap mid-transition simply
 * lands. Scroll positions are written down as you scroll and put back on
 * showing, because a box that has been display:none comes back at the top.
 */

export type Entrance = 'app' | 'home' | 'tab' | 'none'

const ENTRANCE_CLASS: Record<Exclude<Entrance, 'none'>, string> = {
  app: 'enter-app',
  home: 'enter-home',
  tab: 'enter-tab',
}

export function Layer({
  active,
  entrance = 'none',
  className = 'absolute inset-0',
  children,
}: {
  active: boolean
  /** Which entrance to play each time this layer is shown (not on first paint). */
  entrance?: Entrance
  className?: string
  children: ReactNode
}) {
  const parentShown = useShown()
  const shown = active && parentShown
  const ref = useRef<HTMLDivElement>(null)
  const scrolls = useRef(new Map<Element, number>())
  const shownBefore = useRef(false)

  // Remember where every scroller inside was left.
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const onScroll = (e: Event) => {
      const t = e.target
      if (t instanceof Element && active) scrolls.current.set(t, t.scrollTop)
    }
    el.addEventListener('scroll', onScroll, { capture: true, passive: true })
    return () => el.removeEventListener('scroll', onScroll, { capture: true })
  }, [active])

  useLayoutEffect(() => {
    const el = ref.current
    if (!active || !el) return
    for (const [node, top] of scrolls.current) {
      if (node.isConnected && el.contains(node)) node.scrollTop = top
      else scrolls.current.delete(node)
    }
    if (!shownBefore.current) {
      shownBefore.current = true
      return
    }
    if (entrance === 'none') return
    const cls = ENTRANCE_CLASS[entrance]
    el.classList.remove(cls)
    // Restart the animation even if this layer was shown a moment ago.
    void el.offsetWidth
    el.classList.add(cls)
  }, [active, entrance])

  return (
    <div
      ref={ref}
      className={className}
      style={active ? undefined : { display: 'none' }}
      aria-hidden={active ? undefined : true}
      inert={!active}
      data-layer={active ? 'shown' : 'hidden'}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.classList.remove('enter-app', 'enter-home', 'enter-tab')
      }}
    >
      <ShownContext.Provider value={shown}>{children}</ShownContext.Provider>
    </div>
  )
}

/**
 * Tabs that keep their state: each tab is built the first time it is shown
 * and kept from then on. Tabs never visited cost nothing.
 */
export function KeepTabs<K extends string>({
  active,
  render,
  className = 'relative h-full',
  paneClassName = 'absolute inset-0',
  entrance = 'tab',
}: {
  active: K
  render: (key: K) => ReactNode
  className?: string
  paneClassName?: string
  entrance?: Entrance
}) {
  const visited = useRef<K[]>([])
  if (!visited.current.includes(active)) visited.current.push(active)
  return (
    <div className={className}>
      {visited.current.map((key) => (
        <Layer key={key} active={key === active} entrance={entrance} className={paneClassName}>
          {render(key)}
        </Layer>
      ))}
    </div>
  )
}
