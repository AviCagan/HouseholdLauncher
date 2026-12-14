import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Screen, EmptyState } from '@/components/shell/Screen'
import { Icon } from '@/components/primitives/Icon'
import { useData, dataActions } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import { useUI } from '@/store/useUI'
import { useNow } from '@/lib/ticker'
import { fire } from '@/lib/haptics'
import { ActivityBell } from '../activity/ActivityBell'
import { BUCKET_LABEL, TODO_SORTS, doneToday, dueLine, groupTodos, nextSort, type TodoSort } from './buckets'
import { TodoRow } from './TodoRow'

/**
 * To-do (approved Dec 14 design): grouped by when things are due — Overdue,
 * Today, Tomorrow, This week, Later, Whenever — with one button to change the
 * order and the activity bell beside it. What's finished today is a line at
 * the bottom that opens into the list.
 */
export function TodosTab() {
  const todos = useData((s) => s.todos)
  const profiles = useData((s) => s.profiles)
  const profileId = useProfile((s) => s.profileId)
  const sort = useUI((s) => s.sortBy.todos) as TodoSort
  const setSort = useUI((s) => s.setSort)
  const [showDone, setShowDone] = useState(false)
  const minute = Math.floor(useNow() / 60_000)
  const now = useMemo(() => new Date(minute * 60_000), [minute])

  const groups = useMemo(() => groupTodos(todos, sort === 'urgency' || sort === 'added' ? sort : 'due', now), [todos, sort, now])
  const done = useMemo(
    () => todos.filter((t) => t.is_done).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')),
    [todos],
  )
  const openCount = groups.reduce((n, g) => n + g.items.length, 0)
  const today = doneToday(todos, now)
  const current = TODO_SORTS.find((s) => s.key === sort) ?? TODO_SORTS[0]

  const nameOf = (id: string) => profiles.find((p) => p.id === id)?.display_name ?? 'Someone'
  const claim = (id: string, claimedBy: string | null) =>
    profileId && dataActions.toggleClaim('todos', id, profileId, claimedBy, nameOf)

  return (
    <Screen
      title="To-do"
      count={openCount}
      action={
        <>
          <button
            type="button"
            onClick={() => {
              fire('snap')
              setSort('todos', nextSort(current.key))
            }}
            aria-label={`Sorted by ${current.spoken}. Change sort`}
            className="t-head-btn"
            style={{ display: 'flex', gap: 6, padding: '0 12px', font: '700 13px Inter, system-ui, sans-serif' }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
              <path d="M7 4v16M3 16l4 4 4-4M14 6h7M14 12h5M14 18h3" />
            </svg>
            {current.label}
          </button>
          {/* The laptop's strip along the top has the bell already. */}
          <span className="lg:hidden">
            <ActivityBell />
          </span>
        </>
      }
    >
      {openCount === 0 && done.length === 0 ? (
        <EmptyState
          icon={<Icon name="check" size={44} strokeWidth={1.5} />}
          title="All clear"
          hint="Type below to add the first thing — “dentist friday” sets the day too. Swipe a row right to finish it, left to claim it."
        />
      ) : (
        <div className="flex flex-col gap-2 lg:max-w-[760px]">
          {groups.map((group, gi) => (
            <section key={group.key ?? 'all'} className="flex flex-col gap-2">
              {group.key && (
                <div className="t-bucket" style={{ marginTop: gi === 0 ? 0 : 6, color: group.key === 'overdue' ? 'var(--t-red-text)' : undefined }}>
                  {BUCKET_LABEL[group.key]}
                </div>
              )}
              <AnimatePresence initial={false}>
                {group.items.map((todo) => (
                  <motion.div key={todo.id} exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}>
                    <TodoRow
                      id={todo.id}
                      title={todo.title}
                      urgency={todo.urgency}
                      meta={todo.due_at ? dueLine(todo.due_at, now) : null}
                      metaTone={group.key === 'overdue' ? 'late' : 'dim'}
                      claimedBy={todo.claimed_by}
                      profiles={profiles}
                      onComplete={() => dataActions.toggleTodo(todo, profileId)}
                      onClaim={() => claim(todo.id, todo.claimed_by)}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </section>
          ))}

          {done.length > 0 && (
            <button
              type="button"
              onClick={() => {
                fire('tap')
                setShowDone((v) => !v)
              }}
              aria-expanded={showDone}
              className="self-start"
              style={{ marginTop: 2, border: 0, background: 'transparent', font: '700 13px Inter, system-ui, sans-serif', color: 'var(--t-ink-dim)', padding: '6px 0' }}
            >
              {today > 0 ? `${today} done today` : `${done.length} done`} {showDone ? '⌄' : '›'}
            </button>
          )}
          {showDone &&
            done.map((todo) => (
              <TodoRow
                key={todo.id}
                id={todo.id}
                title={todo.title}
                urgency={todo.urgency}
                meta={todo.completed_by ? `Finished by ${nameOf(todo.completed_by)}` : null}
                claimedBy={todo.claimed_by}
                profiles={profiles}
                done
                trailing={
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void dataActions.remove('todos', todo.id)
                    }}
                    aria-label="Delete"
                    className="grid h-8 w-8 place-items-center rounded-full"
                    style={{ color: 'var(--text-faint)' }}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                }
                onComplete={() => dataActions.toggleTodo(todo, profileId)}
                onClaim={() => {}}
              />
            ))}
        </div>
      )}
    </Screen>
  )
}
