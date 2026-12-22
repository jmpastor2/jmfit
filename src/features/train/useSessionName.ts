import { useCallback, useMemo } from 'react'
import { useSets } from '@/data/hooks'
import { useExerciseLookup } from '@/features/exercise/lookup'
import { setsByWorkout } from './history'
import { FREE_WORKOUT, sessionFocus } from './routines'

/**
 * What to call a session: its name or, for a free one, what it was about («Espalda y bíceps»).
 * Eight «Entreno libre» in a row say nothing in a history. Only shown, never saved: it follows
 * the sets if they are corrected.
 */
export function useSessionName(): (workout: { id: string; name: string }) => string {
  const sets = useSets().data
  const lookup = useExerciseLookup()
  const byWorkout = useMemo(() => setsByWorkout(sets ?? []), [sets])
  return useCallback(
    ({ id, name }) =>
      name === FREE_WORKOUT ? (sessionFocus(byWorkout.get(id) ?? [], lookup)?.title ?? name) : name,
    [byWorkout, lookup],
  )
}
