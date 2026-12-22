import { useMemo } from 'react'
import { useActiveProgram, useSets, useWorkouts } from '@/data/hooks'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { useNow } from '@/lib/useNow'
import { ownRoutines, trainsOwnWay, type Routine } from './routines'

const HOUR_MS = 3_600_000

/** The person's own routines, the next one first, and whether they lead over the program. */
export function useOwnRoutines(): { routines: Routine[]; own: boolean } {
  const { program } = useActiveProgram()
  const workouts = useWorkouts().data
  const sets = useSets().data
  const lookup = useExerciseLookup()
  // Two months back does not change from one minute to the next.
  const hour = Math.floor(useNow().getTime() / HOUR_MS)
  const routines = useMemo(
    () => ownRoutines(workouts ?? [], sets ?? [], lookup, new Date((hour + 1) * HOUR_MS)),
    [workouts, sets, lookup, hour],
  )
  return { routines, own: routines.length > 0 && trainsOwnWay(workouts ?? [], program) }
}
