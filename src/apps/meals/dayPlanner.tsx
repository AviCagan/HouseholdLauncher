import { useState } from 'react'
import { toast } from 'sonner'
import { useData } from '@/store/useData'
import { useProfile } from '@/store/useProfile'
import { fire } from '@/lib/haptics'
import type { Dish, Meal } from '@/data/types'
import { addMeal } from './actions'
import { copyMealForDate, mealFromDishes, quickMeal, type PlanDay } from './plan'
import { useMealsUI } from './store'
import { DayPlanSheet } from './PlepTab'

/**
 * Filling a day: the sheet with its four ways (from dishes, a template, a
 * meal made before, or just a note) and what each one does. Shared by the
 * phone's "This week" and the laptop's board.
 */
export function useDayPlanner() {
  const meals = useData((s) => s.meals)
  const templates = useData((s) => s.meal_templates)
  const profileId = useProfile((s) => s.profileId)
  const openSheet = useMealsUI((s) => s.openSheet)
  const celebrate = useMealsUI((s) => s.celebrate)
  const [planning, setPlanning] = useState<PlanDay | null>(null)

  function repeat(source: Meal) {
    const day = planning
    if (!day) return
    setPlanning(null)
    const row = addMeal(copyMealForDate(source, day.date), profileId)
    if (!row) return
    celebrate()
    toast.success(`${row.emoji} ${row.name} — ${day.label === 'Today' ? 'today' : day.label === 'Tomorrow' ? 'tomorrow' : day.short}`)
  }

  function quick(name: string) {
    const day = planning
    if (!day || !name.trim()) return
    setPlanning(null)
    if (addMeal(quickMeal(name, day.date, 2), profileId)) fire('success')
  }

  function fromDishes(picked: Dish[], people: number) {
    const day = planning
    if (!day || picked.length === 0) return
    setPlanning(null)
    const row = addMeal(mealFromDishes(picked, day.date, people), profileId)
    if (!row) return
    celebrate()
    toast.success(`${row.emoji} ${row.name} — ${day.label === 'Today' ? 'today' : day.label === 'Tomorrow' ? 'tomorrow' : day.short}`)
  }

  const sheet = (
    <DayPlanSheet
      day={planning}
      templates={templates}
      meals={meals}
      onClose={() => setPlanning(null)}
      onTemplate={(t) => {
        const day = planning
        setPlanning(null)
        if (day) openSheet({ kind: 'meal', meal: null, template: t, date: day.date })
      }}
      onRepeat={repeat}
      onQuick={quick}
      onDishes={fromDishes}
    />
  )
  return { planning, setPlanning, sheet }
}

