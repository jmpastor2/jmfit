/**
 * Set techniques: other ways to do the sets of an exercise. Pyramids change the load from set to
 * set; drop sets, rest-pause and myo-reps add short sets right after the last one. The engine
 * still decides the load of the heaviest set (see `recommend`): this only shapes around it.
 */
import type { Exercise, SetTarget, SetTechnique } from '../types'
import { roundToIncrement } from './e1rm'

export interface TechniqueInfo {
  id: SetTechnique
  label: string
  /** One line for the person choosing it. */
  what: string
}

export const TECHNIQUES: readonly TechniqueInfo[] = [
  {
    id: 'pyramid',
    label: 'Pirámide',
    what: 'Subes un poco el peso en cada serie y bajas repeticiones. La última es la fuerte.',
  },
  {
    id: 'reverse',
    label: 'Pirámide inversa',
    what: 'La más pesada primero, fresco. Luego menos peso y más repeticiones.',
  },
  {
    id: 'drop',
    label: 'Drop set',
    what: 'Al acabar la última, quitas un 20 % y sigues sin descansar. Dos veces.',
  },
  {
    id: 'rest_pause',
    label: 'Rest-pause',
    what: 'Tras la última, 15 segundos y las que salgan con el mismo peso. Dos veces.',
  },
  {
    id: 'myo',
    label: 'Myo-reps',
    what: 'Tras la última, tandas de 5 con 15 segundos entre ellas, hasta que no salgan.',
  },
]

export const techniqueInfo = (id: SetTechnique | undefined): TechniqueInfo | null =>
  TECHNIQUES.find((t) => t.id === id) ?? null

type ShapedExercise = Pick<Exercise, 'increment' | 'bodyweight' | 'timed' | 'equipment'>

/** The techniques that make sense on an exercise: held ones have none, bodyweight has no drops. */
export function techniquesFor(e: ShapedExercise): readonly TechniqueInfo[] {
  if (e.timed || e.equipment === 'cardio') return []
  if (e.bodyweight) return TECHNIQUES.filter((t) => t.id === 'rest_pause' || t.id === 'myo')
  return TECHNIQUES
}

/** Load between one set of a pyramid and the next: small enough for every set to be a work set. */
const PYRAMID_STEP = 0.05
/** Load of each set after the first in a reverse pyramid. */
const REVERSE_STEP = 0.1
const REPS_PER_STEP = 2

/**
 * The work sets of a pyramid, built around the heaviest load the engine asked for. Any other
 * technique (or a first time, with no load yet) leaves them as they are.
 */
export function shapeWork(
  work: readonly SetTarget[],
  technique: SetTechnique | undefined,
  exercise: ShapedExercise,
): SetTarget[] {
  if ((technique !== 'pyramid' && technique !== 'reverse') || work.length < 2) return [...work]
  const top = Math.max(...work.map((t) => t.weight ?? 0))
  const heavy = technique === 'pyramid' ? work[work.length - 1]! : work[0]!
  return work.map((t, i) => {
    const steps = technique === 'pyramid' ? work.length - 1 - i : i
    const lighter = 1 - steps * (technique === 'pyramid' ? PYRAMID_STEP : REVERSE_STEP)
    return {
      ...t,
      weight:
        steps === 0 || top <= 0
          ? top > 0
            ? top
            : t.weight
          : Math.max(0, roundToIncrement(top * lighter, exercise.increment, 'nearest')),
      repMin: heavy.repMin + steps * REPS_PER_STEP,
      repMax: heavy.repMax + steps * REPS_PER_STEP,
    }
  })
}

/** The next set of a pyramid keeps its step from what was really lifted in the one before. */
export function nextInShape(
  target: SetTarget,
  planned: SetTarget,
  done: { weight: number | null },
): SetTarget {
  if (target.weight == null || planned.weight == null || done.weight == null) {
    return done.weight != null && target.weight == null
      ? { ...target, weight: done.weight }
      : target
  }
  const shift = done.weight - planned.weight
  return { ...target, weight: Math.max(0, Math.round((target.weight + shift) * 1000) / 1000) }
}

/** Techniques that end with short sets, and the seconds before each of them. */
export const MINI_REST: Partial<Record<SetTechnique, number>> = { drop: 0, rest_pause: 15, myo: 15 }

const MINIS: Partial<Record<SetTechnique, number>> = { drop: 2, rest_pause: 2, myo: 4 }

/** Short sets a technique adds after the last one. */
export const minisOf = (technique: SetTechnique | undefined): number =>
  (technique && MINIS[technique]) ?? 0

/**
 * The short sets that follow the last work set, from what that set was (or was going to be).
 * Their reps are a starting point for the field: the instruction is «as many as you can».
 */
export function miniTargets(
  technique: SetTechnique | undefined,
  last: { weight: number | null; reps: number },
  exercise: ShapedExercise,
  firstIndex: number,
  count = minisOf(technique),
): SetTarget[] {
  if (!technique || !minisOf(technique)) return []
  let weight = last.weight
  return Array.from({ length: count }, (_, i): SetTarget => {
    if (technique === 'drop' && weight != null && weight > 0) {
      const next = roundToIncrement(weight * 0.8, exercise.increment, 'nearest')
      weight = Math.max(0, next < weight ? next : weight - exercise.increment)
    }
    const reps =
      technique === 'drop'
        ? Math.max(4, Math.round(last.reps * 0.6))
        : technique === 'rest_pause'
          ? Math.max(2, Math.round(last.reps / 3))
          : last.reps >= 10
            ? 5
            : 3
    return {
      setIndex: firstIndex + i,
      kind: 'drop',
      weight,
      repMin: reps,
      repMax: reps,
      rir: 0,
    }
  })
}
