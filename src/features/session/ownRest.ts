/**
 * The rest the person really takes, from the time between one set and the next. The plan says
 * two minutes and the heavy sets of the last weeks were four apart: the alarm rang long before
 * anyone was ready. Pure functions.
 */
import type { WorkoutFull } from '@/data/rows'
import type { Exercise, LoggedSet, Slot } from '@/domain/types'
import { SET_SECONDS } from '@/features/train/history'
import { byText } from '@/lib/compare'
import { isMini } from './model'

type Lookup = (id: string) => Pick<Exercise, 'compound'>

/** Sessions looked at: what is done now, not in the summer. */
const RECENT = 8
/** Gaps shorter than this are sets logged together; longer, a break or a taken machine. */
const GAP_MIN = 45
const GAP_MAX = 600
const ENOUGH = 4
/** Under this difference it is not worth a word. */
const WORTH_SEC = 45

const median = (xs: readonly number[]) => xs.toSorted((a, b) => a - b)[xs.length >> 1]!

/**
 * The usual rest per exercise, in steps of 15 s: its own gaps when there are enough, or those
 * of all the exercises of its kind (compound or not). Null when nothing says.
 */
export function ownRests(
  sets: readonly LoggedSet[],
  workouts: readonly WorkoutFull[],
  lookup: Lookup,
): (exerciseId: string) => number | null {
  const recent = new Set(
    workouts
      .filter((w) => w.endedAt)
      .toSorted((a, b) => byText(b.startedAt, a.startedAt))
      .slice(0, RECENT)
      .map((w) => w.id),
  )
  const gaps = new Map<string, number[]>()
  const add = (key: string, gap: number) => {
    const list = gaps.get(key)
    if (list) list.push(gap)
    else gaps.set(key, [gap])
  }
  const kindOf = (id: string) => (lookup(id).compound ? '+compound' : '+single')
  const last = new Map<string, LoggedSet>()
  const work = sets
    .filter((s) => recent.has(s.workoutId) && s.kind !== 'warmup' && !s.paced)
    .toSorted((a, b) => byText(a.doneAt, b.doneAt) || a.setIndex - b.setIndex)
  for (const s of work) {
    const before = last.get(s.workoutId)
    last.set(s.workoutId, s)
    // Another exercise in between (a change of machine, a superset): not a rest.
    if (!before || before.exerciseId !== s.exerciseId || isMini(s)) continue
    const gap = (Date.parse(s.doneAt) - Date.parse(before.doneAt)) / 1000
    if (gap < GAP_MIN || gap > GAP_MAX) continue
    add(s.exerciseId, gap)
    add(kindOf(s.exerciseId), gap)
  }
  return (id) => {
    const list = [gaps.get(id), gaps.get(kindOf(id))].find((g) => g && g.length >= ENOUGH)
    if (!list) return null
    // The set itself is in the gap: from «done» to «done».
    return Math.max(30, Math.round((median(list) - SET_SECONDS) / 15) * 15)
  }
}

/** The usual rest of a slot when it is far enough from the planned one to be worth offering. */
export function restToOffer(
  slot: Slot | undefined,
  own: (exerciseId: string) => number | null,
): number | null {
  if (!slot || slot.dynamic || slot.superset) return null
  const sec = own(slot.exerciseId)
  return sec != null && Math.abs(sec - slot.restSec) >= WORTH_SEC ? sec : null
}

/** The same slots with the rest the person takes in each; the ones already close, untouched. */
export const withOwnRest = (
  slots: readonly Slot[],
  own: (exerciseId: string) => number | null,
): Slot[] => slots.map((s) => ({ ...s, restSec: restToOffer(s, own) ?? s.restSec }))
