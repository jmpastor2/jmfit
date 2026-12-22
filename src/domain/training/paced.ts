/** Which logged sets were done to a clock: those of the slots of a dynamic block. */
import type { LoggedSet, Slot } from '../types'

interface PlannedWorkout {
  id: string
  plan: readonly Slot[]
}

/** The whole workout is a dynamic one (not a session with a dynamic finish). */
export const isDynamicWorkout = (w: Pick<PlannedWorkout, 'plan'>) =>
  w.plan.length > 0 && w.plan.every((s) => s.dynamic)

let last: { sets: readonly LoggedSet[]; key: string; out: LoggedSet[] } | null = null

/**
 * The sets, with `paced` on the ones of dynamic blocks. Without any, the same array comes back;
 * with some, the result is kept until the sets or the blocks change, so what depends on it is
 * not computed again for every write to a workout.
 */
export function tagPaced(
  sets: LoggedSet[],
  workouts: readonly PlannedWorkout[] | undefined,
): LoggedSet[] {
  const slots = new Set<string>()
  for (const w of workouts ?? [])
    w.plan.forEach((s, i) => {
      if (s.dynamic) slots.add(`${w.id}:${i}`)
    })
  if (!slots.size) return sets
  const key = [...slots].join('|')
  if (last?.sets === sets && last.key === key) return last.out
  const out = sets.map((s) =>
    slots.has(`${s.workoutId}:${s.exerciseIndex}`) ? { ...s, paced: true } : s,
  )
  last = { sets, key, out }
  return out
}
