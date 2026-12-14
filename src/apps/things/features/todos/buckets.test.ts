import { describe, expect, it } from 'vitest'
import { buildSampleDb } from '@/preview/sampleData'
import type { Todo } from '@/data/types'
import { bucketOf, doneToday, dueLine, groupTodos, nextSort } from './buckets'

const NOW = new Date(2026, 0, 4, 18, 30) // Sunday evening
const todos = buildSampleDb(NOW).todos as Todo[]
const at = (d: number, h = 23, m = 59) => new Date(2026, 0, 4 + d, h, m).toISOString()

describe('bucketOf', () => {
  it('sorts deadlines into the design’s groups', () => {
    expect(bucketOf({ due_at: at(-2) }, NOW)).toBe('overdue')
    expect(bucketOf({ due_at: at(0, 12, 0) }, NOW)).toBe('overdue') // earlier today
    expect(bucketOf({ due_at: at(0) }, NOW)).toBe('today')
    expect(bucketOf({ due_at: at(1, 10, 0) }, NOW)).toBe('tomorrow')
    expect(bucketOf({ due_at: at(3) }, NOW)).toBe('week')
    expect(bucketOf({ due_at: at(9) }, NOW)).toBe('later')
    expect(bucketOf({ due_at: null }, NOW)).toBe('whenever')
  })
})

describe('groupTodos', () => {
  it('groups by due date in the design’s order, open to-dos only', () => {
    const groups = groupTodos(todos, 'due', NOW)
    expect(groups.map((g) => g.key)).toEqual(['overdue', 'tomorrow', 'week', 'whenever'])
    expect(groups[0].items.map((t) => t.title)).toEqual(['Renew car registration'])
    expect(groups.flatMap((g) => g.items).some((t) => t.is_done)).toBe(false)
  })

  it('is one flat list for the other sorts', () => {
    const byUrgency = groupTodos(todos, 'urgency', NOW)
    expect(byUrgency).toHaveLength(1)
    expect(byUrgency[0].key).toBeNull()
    expect(byUrgency[0].items[0].urgency).toBe(2)
  })

  it('cycles the sort button through due, urgency, newest', () => {
    expect(nextSort('due')).toBe('urgency')
    expect(nextSort('urgency')).toBe('added')
    expect(nextSort('added')).toBe('due')
  })
})

describe('dueLine', () => {
  it('reads like the design', () => {
    expect(dueLine(at(-2), NOW)).toBe('Was due Friday')
    expect(dueLine(at(1, 10, 0), NOW)).toBe('Tomorrow, 10:00')
    expect(dueLine(at(3), NOW)).toBe('Wednesday')
    expect(dueLine(at(0), NOW)).toBe('Today')
    expect(dueLine(at(-1), NOW)).toBe('Was due yesterday')
  })
})

describe('doneToday', () => {
  it('counts what was finished today', () => {
    expect(doneToday(todos, NOW)).toBe(2)
  })
})
