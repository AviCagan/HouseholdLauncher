import { useRef } from 'react'
import { TABS, useUI } from '@/store/useUI'
import { useLauncher } from '@/store/useLauncher'
import { useData } from '@/store/useData'
import { fire } from '@/lib/haptics'
import type { TabKey } from '@/data/types'

/**
 * The tab row in Things' bottom card (approved Dec 14 design): a home button,
 * then the four tabs, the current one filled. Shopping carries its count.
 *
 * You can still drag along it: hold and slide, and the tabs change under
 * your thumb with a tick on each crossing (pointer capture on the row, as the
 * old dock did). The home button is outside the drag surface, so a slide can
 * never fling you back to the launcher by accident.
 */

const ICON: Record<TabKey, string> = {
  todos: 'M5 12l5 5L20 7',
  chores: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  shopping: 'M2 3h3l2.7 12.4a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.5L21 8H6',
  wishlist: 'M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
}

export function ThingsDock() {
  const tab = useUI((s) => s.tab)
  const setTab = useUI((s) => s.setTab)
  const goHome = useLauncher((s) => s.goHome)
  const toBuy = useData((s) => s.shopping_items.reduce((n, i) => (i.is_done ? n : n + 1), 0))
  const rowRef = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const lastIndex = useRef(-1)

  function selectAt(clientX: number) {
    const el = rowRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const i = Math.min(TABS.length - 1, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * TABS.length)))
    if (i === lastIndex.current) return
    lastIndex.current = i
    const next = TABS[i].key
    if (next !== useUI.getState().tab) {
      fire('snap')
      setTab(next)
    }
  }

  return (
    <nav aria-label="Sections" className="flex" style={{ gap: 4 }}>
      <button
        type="button"
        aria-label="Home"
        onClick={() => {
          fire('tap')
          goHome()
        }}
        className="grid shrink-0 place-items-center"
        style={{ width: 52, height: 50, borderRadius: 16, color: 'var(--t-ink)', background: 'var(--t-card-2)' }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
        </svg>
      </button>
      <div
        ref={rowRef}
        className="flex min-w-0 flex-1"
        style={{ gap: 4, touchAction: 'none' }}
        onPointerDown={(e) => {
          if (e.pointerType === 'mouse') return
          dragging.current = true
          lastIndex.current = -1
          try {
            e.currentTarget.setPointerCapture(e.pointerId)
          } catch {
            /* a synthetic pointer: taps still work through onClick */
          }
          // Selecting on the press, not the release: with the pointer
          // captured, the click lands on the row rather than the tab — and
          // a tab that changes under the finger is the faster one anyway.
          selectAt(e.clientX)
        }}
        onPointerMove={(e) => {
          if (dragging.current) selectAt(e.clientX)
        }}
        onPointerUp={() => {
          dragging.current = false
          lastIndex.current = -1
        }}
        onPointerCancel={() => {
          dragging.current = false
          lastIndex.current = -1
        }}
      >
        {TABS.map((t) => {
          const on = t.key === tab
          return (
            <button
              key={t.key}
              type="button"
              aria-current={on ? 'page' : undefined}
              onClick={() => {
                if (on) return
                fire('snap')
                setTab(t.key)
              }}
              className="relative flex min-w-0 flex-1 flex-col items-center justify-center"
              style={{
                height: 50,
                gap: 2,
                borderRadius: 16,
                background: on ? 'var(--accent)' : 'transparent',
                color: on ? '#fff' : 'var(--t-nav)',
                fontSize: 11,
                fontWeight: on ? 800 : 700,
              }}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={t.key === 'todos' && on ? 3 : 2.2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {t.key === 'shopping' && (
                  <>
                    <circle cx="9" cy="20" r="1.5" />
                    <circle cx="18" cy="20" r="1.5" />
                  </>
                )}
                <path d={ICON[t.key]} />
              </svg>
              {t.label}
              {t.key === 'shopping' && !on && toBuy > 0 && (
                <span aria-label={`${toBuy} to buy`} style={{ position: 'absolute', top: 4, right: 12, fontSize: 10, fontWeight: 800, color: 'var(--accent)' }}>
                  {toBuy}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </nav>
  )
}
