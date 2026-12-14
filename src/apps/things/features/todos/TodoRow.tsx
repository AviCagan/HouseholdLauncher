import type { ReactNode } from 'react'
import { SwipeRow } from '@/components/primitives/SwipeRow'
import { Icon } from '@/components/primitives/Icon'
import { useUI } from '@/store/useUI'
import { fire } from '@/lib/haptics'
import { normalizeUrgency, type Profile, type Urgency } from '@/data/types'

/**
 * One to-do as a card (approved Dec 14 design): ring to finish it, title and
 * when it's due, and whose it is on the right. Swipe right finishes, swipe
 * left claims, a long press edits everything — the gestures every list in
 * Things already had.
 *
 * The coloured bar on the left edge is the urgency: red for urgent, amber for
 * medium, none for low.
 */

const SPINE: Record<Urgency, string | null> = { 0: null, 1: 'var(--t-amber)', 2: 'var(--t-red)' }

export function TodoRow({
  id,
  table = 'todos',
  title,
  urgency,
  meta,
  metaTone = 'dim',
  claimedBy,
  profiles,
  done = false,
  trailing,
  onComplete,
  onClaim,
}: {
  id: string
  table?: 'todos' | 'chores' | 'shopping_items'
  title: string
  urgency: Urgency
  meta?: string | null
  metaTone?: 'dim' | 'late'
  claimedBy: string | null
  profiles: Profile[]
  done?: boolean
  trailing?: ReactNode
  onComplete: () => void
  onClaim: () => void
}) {
  const openSheet = useUI((s) => s.openSheet)
  const spine = done ? null : SPINE[normalizeUrgency(urgency)]
  return (
    <SwipeRow
      onComplete={onComplete}
      onClaim={onClaim}
      completeColor="var(--t-green)"
      onLongPress={() => openSheet({ kind: 'item', table, id })}
      claimLabel={<span className="text-[13px] font-bold" style={{ color: 'var(--text-dim)' }}>claim</span>}
    >
      <div
        className="relative flex items-center gap-3"
        // 58 and 52 tall with the card's 2.5px outline, as drawn.
        style={{ minHeight: meta ? 53 : 47, padding: meta ? '6px 10px 6px 12px' : '4px 10px 4px 12px', boxSizing: 'border-box', lineHeight: 1.3 }}
      >
        {spine && (
          <span
            aria-hidden
            className={urgency === 2 ? 'urgent-glow' : undefined}
            style={{ position: 'absolute', left: 0, top: 12, bottom: 12, width: 5, borderRadius: '0 4px 4px 0', background: spine }}
          />
        )}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onComplete()
          }}
          aria-label={done ? 'Mark not done' : 'Mark done'}
          className="grid shrink-0 place-items-center"
          style={{
            width: 28,
            height: 28,
            borderRadius: 14,
            border: `2.5px solid ${done ? 'var(--t-green)' : 'var(--t-ink)'}`,
            background: done ? 'var(--t-green)' : 'var(--t-card)',
            color: '#fff',
          }}
        >
          {done && (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden>
              <path d="M5 12l5 5L20 7" />
            </svg>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div
            className="truncate"
            style={{ fontSize: 15, fontWeight: 700, color: done ? 'var(--t-ink-faint)' : 'var(--t-ink)', textDecoration: done ? 'line-through' : 'none' }}
          >
            {title}
          </div>
          {meta && (
            <div className="truncate" style={{ fontSize: 12, fontWeight: metaTone === 'late' ? 700 : 600, color: metaTone === 'late' ? 'var(--t-red-text)' : 'var(--t-ink-dim)' }}>
              {meta}
            </div>
          )}
        </div>
        {trailing}
        {/* Laptop only: the long-press that opens the editor is a touch gesture. */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            fire('tap')
            openSheet({ kind: 'item', table, id })
          }}
          aria-label="Edit"
          className="hidden h-8 w-8 shrink-0 place-items-center rounded-full lg:grid"
          style={{ color: 'var(--text-dim)' }}
        >
          <Icon name="pencil" size={15} />
        </button>
        {!done && <ClaimAvatar claimedBy={claimedBy} profiles={profiles} onClick={onClaim} />}
      </div>
    </SwipeRow>
  )
}

/** Whose it is: their initial on their colour, or a dashed + to take it. */
export function ClaimAvatar({ claimedBy, profiles, onClick }: { claimedBy: string | null; profiles: Profile[]; onClick: () => void }) {
  const owner = profiles.find((p) => p.id === claimedBy) ?? null
  const click = (e: React.MouseEvent) => {
    e.stopPropagation()
    onClick()
  }
  if (!owner) {
    return (
      <button
        type="button"
        onClick={click}
        aria-label="Claim this"
        className="grid shrink-0 place-items-center"
        style={{ width: 34, height: 34, borderRadius: 17, border: '2px dashed var(--t-ink-faint)', background: 'transparent', color: 'var(--t-ink-faint)' }}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden>
          <path d="M12 5v14M5 12h14" />
        </svg>
      </button>
    )
  }
  return (
    <button
      type="button"
      onClick={click}
      aria-label={`Claimed by ${owner.display_name}. Tap to release.`}
      title={owner.display_name}
      className="grid shrink-0 place-items-center"
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        border: '2px solid var(--t-ink)',
        background: `color-mix(in oklab, ${owner.color_hex} 18%, white)`,
        color: `color-mix(in oklab, ${owner.color_hex} 72%, black)`,
        fontSize: 13,
        fontWeight: 800,
      }}
    >
      {owner.display_name.trim().charAt(0).toUpperCase()}
    </button>
  )
}
