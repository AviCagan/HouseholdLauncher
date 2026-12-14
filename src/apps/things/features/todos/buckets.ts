import type { Todo } from '@/data/types'
import { daysUntil, isOverdue } from '@/lib/deadline'

/**
 * The To-do list grouped by when things are due (approved Dec 14 design):
 * Overdue, Today, Tomorrow, This week, Later, and Whenever for the ones with
 * no deadline — which is most of them, and they sit at the bottom.
 *
 * Pure, with `now` injected, so the boundaries are tested on fixed dates.
 */

export type TodoSort = 'due' | 'urgency' | 'added'

export const TODO_SORTS: { key: TodoSort; label: string; spoken: string }[] = [
  { key: 'due', label: 'Due', spoken: 'due date' },
  { key: 'urgency', label: 'Urgency', spoken: 'urgency' },
  { key: 'added', label: 'Newest', spoken: 'newest first' },
]

export const nextSort = (sort: TodoSort): TodoSort => {
  const i = TODO_SORTS.findIndex((s) => s.key === sort)
  return TODO_SORTS[(i + 1) % TODO_SORTS.length].key
}

export type BucketKey = 'overdue' | 'today' | 'tomorrow' | 'week' | 'later' | 'whenever'

export const BUCKET_LABEL: Record<BucketKey, string> = {
  overdue: 'Overdue',
  today: 'Today',
  tomorrow: 'Tomorrow',
  week: 'This week',
  later: 'Later',
  whenever: 'Whenever',
}

const ORDER: BucketKey[] = ['overdue', 'today', 'tomorrow', 'week', 'later', 'whenever']

export function bucketOf(todo: Pick<Todo, 'due_at'>, now: Date): BucketKey {
  if (!todo.due_at) return 'whenever'
  if (isOverdue(todo.due_at, now)) return 'overdue'
  const days = daysUntil(todo.due_at, now)
  if (days <= 0) return 'today'
  if (days === 1) return 'tomorrow'
  if (days < 7) return 'week'
  return 'later'
}

export interface TodoGroup {
  /** null: one flat list, no heading (any sort but "due"). */
  key: BucketKey | null
  items: Todo[]
}

const byUrgencyThenNewest = (a: Todo, b: Todo) => b.urgency - a.urgency || b.sort_order - a.sort_order

/** Open to-dos, grouped and ordered for the chosen sort. */
export function groupTodos(todos: Todo[], sort: TodoSort, now: Date): TodoGroup[] {
  const open = todos.filter((t) => !t.is_done)
  if (sort === 'urgency') return open.length ? [{ key: null, items: [...open].sort(byUrgencyThenNewest) }] : []
  if (sort === 'added') return open.length ? [{ key: null, items: [...open].sort((a, b) => b.sort_order - a.sort_order) }] : []

  const groups = new Map<BucketKey, Todo[]>()
  for (const t of open) {
    const k = bucketOf(t, now)
    groups.set(k, [...(groups.get(k) ?? []), t])
  }
  return ORDER.filter((k) => groups.has(k)).map((key) => ({
    key,
    items: groups.get(key)!.sort((a, b) =>
      key === 'whenever' ? byUrgencyThenNewest(a, b) : a.due_at!.localeCompare(b.due_at!) || byUrgencyThenNewest(a, b),
    ),
  }))
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** A deadline at 23:59 means "that day"; anything else has a time worth saying. */
function timeOf(d: Date): string | null {
  if (d.getHours() === 23 && d.getMinutes() === 59) return null
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/**
 * The line under a to-do: "Was due Friday", "Tomorrow, 10:00", "Wednesday",
 * "Mar 4". Spelled out by hand so it reads the same on every phone.
 */
export function dueLine(iso: string, now: Date): string {
  const due = new Date(iso)
  const days = daysUntil(iso, now)
  const time = timeOf(due)
  const withTime = (s: string) => (time ? `${s}, ${time}` : s)
  if (isOverdue(iso, now)) {
    if (days === 0) return withTime('Was due today')
    if (days === -1) return 'Was due yesterday'
    if (days > -7) return `Was due ${WEEKDAY[due.getDay()]}`
    return `Was due ${due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`
  }
  if (days === 0) return withTime('Today')
  if (days === 1) return withTime('Tomorrow')
  if (days < 7) return withTime(WEEKDAY[due.getDay()])
  return withTime(due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }))
}

/** Finished today, for the "2 done today ›" line. */
export function doneToday(todos: Todo[], now: Date): number {
  return todos.filter((t) => t.is_done && t.completed_at && daysUntil(t.completed_at, now) === 0).length
}
