import { fire } from '@/lib/haptics'
import { useUI } from '@/store/useUI'

/**
 * Things' one settings gear on a phone: in the top bar's right-hand corner,
 * in the same place on every list. It sits over the tabs rather than inside
 * each one, so it doesn't move or redraw when the list changes; each tab's
 * header keeps the room for it (`--screen-head-reserve`, see Screen).
 * The laptop's strip along the top has its own.
 */
export function ThingsGear() {
  return (
    <button
      type="button"
      onClick={() => {
        fire('tap')
        useUI.getState().openSheet({ kind: 'settings' })
      }}
      aria-label="Things settings"
      className="t-head-btn"
      // Inline, not a utility: .t-head-btn sets its own position, unlayered.
      style={{ position: 'absolute', zIndex: 30, top: 'max(var(--safe-top), 16px)', right: 16, width: 40 }}
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
      </svg>
    </button>
  )
}
