import { useMemo } from 'react'
import { useSets, useWorkouts } from '@/data/hooks'
import type { Slot } from '@/domain/types'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { extraMinutes, minutesAtPace } from './history'

/** Minutes a session will take this person, from how long the last ones really took. */
export function useSessionMinutes(): (slots: readonly Slot[]) => number {
  const workouts = useWorkouts().data
  const sets = useSets().data
  const lookup = useExerciseLookup()
  return useMemo(() => {
    const extra = extraMinutes(workouts ?? [], sets ?? [], lookup)
    return (slots) => minutesAtPace(slots, extra, lookup)
  }, [workouts, sets, lookup])
}
