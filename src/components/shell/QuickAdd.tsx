import { useRef, useState, type ReactNode } from 'react'
import { URGENCY_META, type Urgency } from '@/data/types'
import { fire } from '@/lib/haptics'

/**
 * Always-visible add field, in the card above the tab row, in thumb reach.
 *
 * Enter commits and *keeps focus*, so a run of items goes in without ever
 * reaching for the screen again. This is the "easy add" requirement.
 *
 * Drawn as the approved Dec 14 add row: a soft rounded field with a round
 * accent button at its end. The urgency dot sits just before that button,
 * small: a hollow ring for low, a dot for medium, a larger red dot for
 * urgent. Words still count too — "urgent" or "asap" in the text makes an
 * item urgent whatever the dot says (each row's onSubmit reads them).
 */

const URGENCY_COLORS: Record<Urgency, string> = {
  0: 'var(--u-low)',
  1: 'var(--u-med)',
  2: 'var(--u-urgent)',
}

export function QuickAdd({
  placeholder,
  onSubmit,
  leading,
  defaultUrgency = 1,
  showUrgency = true,
}: {
  placeholder: string
  onSubmit: (title: string, urgency: Urgency) => void | Promise<void>
  /** Extra control shown inside the field — the store chip on Shopping. */
  leading?: ReactNode
  defaultUrgency?: Urgency
  showUrgency?: boolean
}) {
  const [value, setValue] = useState('')
  const [urgency, setUrgency] = useState<Urgency>(defaultUrgency)
  const [focused, setFocused] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function commit() {
    const title = value.trim()
    if (!title) return
    void onSubmit(title, urgency)
    setValue('')
    setUrgency(defaultUrgency)
    inputRef.current?.focus()
  }

  function cycleUrgency() {
    const next = ((urgency + 1) % 3) as Urgency
    setUrgency(next)
    fire('snap')
  }

  return (
    <div
      className="pointer-events-auto flex items-center gap-2"
      style={{
        height: 44,
        padding: leading ? '0 4px 0 6px' : '0 4px 0 12px',
        borderRadius: 18,
        background: 'var(--surface-2)',
        outline: focused ? '2px solid var(--accent-muted)' : 'none',
        outlineOffset: -2,
      }}
    >
      {leading}


      <input
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder.replace(/….*$/, '')}
        enterKeyHint="done"
        className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-[var(--text-faint)]"
        style={{ border: 0, font: '600 15px Inter, system-ui, sans-serif', color: 'var(--text)' }}
      />

      {showUrgency && (
        <button
          type="button"
          onPointerDown={(e) => e.preventDefault() /* keep the keyboard up */}
          onClick={cycleUrgency}
          aria-label={`Urgency: ${URGENCY_META[urgency].label}. Tap to change.`}
          className="grid shrink-0 place-items-center"
          style={{ width: 28, height: 36, border: 0, background: 'transparent', padding: 0 }}
        >
          <span
            aria-hidden
            className="block rounded-full"
            style={{
              width: urgency === 2 ? 11 : 9,
              height: urgency === 2 ? 11 : 9,
              boxSizing: 'border-box',
              background: urgency === 0 ? 'transparent' : URGENCY_COLORS[urgency],
              border: urgency === 0 ? `1.5px solid ${URGENCY_COLORS[0]}` : 0,
              boxShadow: urgency === 2 ? `0 0 0 3px color-mix(in oklab, ${URGENCY_COLORS[2]} 22%, transparent)` : undefined,
            }}
          />
        </button>
      )}

      <button
        onClick={commit}
        aria-label="Add"
        className="quick-add-btn grid shrink-0 place-items-center text-white"
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          border: '2px solid var(--border-strong)',
          background: 'var(--accent)',
        }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    </div>
  )
}
