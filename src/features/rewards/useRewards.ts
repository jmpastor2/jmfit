import { useMemo } from 'react'
import { useScans, useSets, useWorkouts } from '@/data/hooks'
import type { LoggedSet, PersonalRecord } from '@/domain/types'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { recordsBySet } from '@/features/train/history'
import { rewardsOf, type Rewards } from './rewards'

// The records of the whole history take most of the time: kept while the sets are the same.
const cache = new WeakMap<readonly LoggedSet[], Map<string, PersonalRecord[]>>()
function recordsOf(sets: readonly LoggedSet[]) {
  let records = cache.get(sets)
  if (!records) cache.set(sets, (records = recordsBySet(sets)))
  return records
}

/** Level, medals and challenges as they stand; null while the history is not here. */
export function useRewards(now: Date): Rewards | null {
  const workouts = useWorkouts().data
  const sets = useSets().data
  const bodyweight = useScans().data?.at(-1)?.peso ?? null
  const lookup = useExerciseLookup()
  const day = now.toDateString()
  return useMemo(
    () =>
      workouts && sets
        ? rewardsOf({
            workouts,
            sets,
            records: recordsOf(sets),
            lookup,
            now: new Date(day),
            bodyweight,
          })
        : null,
    [workouts, sets, lookup, day, bodyweight],
  )
}
