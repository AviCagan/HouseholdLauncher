import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Icon } from '../primitives/Icon'
import { fire } from '@/lib/haptics'

/**
 * Standard tab layout: header, scrolling body, room for the bottom card.
 *
 * The header is the approved Dec 14 one: the title with a highlighter through
 * it, the count beside it, and the tab's own buttons on the right. The body
 * clears the floating add-and-tabs card at the bottom.
 */
export function Screen({
  title,
  count,
  subtitle,
  action,
  children,
}: {
  title: string
  count?: number
  /** Sits under the title. */
  subtitle?: ReactNode
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 px-4 pt-[max(var(--safe-top),16px)] lg:px-6 lg:pt-5">
        {/* An app can keep a corner of the bar for a button of its own that
            stays put across its tabs (Things' gear): --screen-head-reserve. */}
        <div className="flex items-center justify-between gap-3" style={{ paddingRight: 'var(--screen-head-reserve, 0px)' }}>
          {/* min-w-0 so a long action keeps its own width and squeezes the
              title instead of wrapping itself onto two lines. */}
          <div className="flex min-w-0 items-baseline gap-2">
            <h1 className="screen-title truncate text-[27px] font-bold tracking-tight">{title}</h1>
            {count !== undefined && count > 0 && <span className="screen-count shrink-0">{count}</span>}
          </div>
          {action && <div className="flex shrink-0 items-center gap-1.5">{action}</div>}
        </div>
        {subtitle && <div className="pt-0.5">{subtitle}</div>}
      </header>

      {/* Bottom padding clears the floating add-and-tabs card. */}
      <div className="scroll-y min-h-0 flex-1 px-4 pb-[calc(var(--safe-bottom)+170px)] pt-[14px] lg:px-6 lg:pb-12">{children}</div>
    </div>
  )
}

/** Collapsible group — used for Done, Resting, and per-store shopping groups. */
export function Section({
  label,
  count,
  children,
  defaultOpen = false,
  accent,
  icon,
}: {
  label: string
  count: number
  children: ReactNode
  defaultOpen?: boolean
  accent?: string
  icon?: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  if (count === 0) return null

  return (
    <div className="mt-4">
      <button
        onClick={() => {
          fire('tap')
          setOpen((o) => !o)
        }}
        className="flex w-full items-center gap-2 px-2 py-2"
      >
        <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ duration: 0.18 }}>
          <Icon name="chevron" size={15} strokeWidth={2.6} />
        </motion.span>
        {icon}
        <span
          className="section-label text-[13px] font-semibold uppercase tracking-wide"
          style={{ color: accent ?? 'var(--text-dim)' }}
        >
          {label}
        </span>
        <span className="text-[13px]" style={{ color: 'var(--text-faint)' }}>
          {count}
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="flex flex-col gap-2 pt-1">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  hint,
}: {
  icon: ReactNode
  title: string
  hint: string
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="empty-state grid place-items-center gap-3 px-8 py-16 text-center"
    >
      <span style={{ color: 'var(--text-faint)', opacity: 0.5 }}>{icon}</span>
      <span className="text-[16px] font-semibold">{title}</span>
      <span className="max-w-[260px] text-[13px]" style={{ color: 'var(--text-faint)' }}>
        {hint}
      </span>
    </motion.div>
  )
}
