/**
 * Session model: glue between the logged data and the training engine. Pure functions, so the
 * screen stays a thin view and the rules are testable.
 */
import {
  adjustNextSet,
  buildWarmups,
  learnShape,
  MINI_REST,
  minisOf,
  miniTargets,
  nextInShape,
  ownTechnique,
  recommend,
  shapeLike,
  shapeWork,
  stepOf,
  techniquesFor,
  topsOf,
  type HistorySession,
} from '@/domain/training'
import type {
  Exercise,
  LoggedSet,
  Muscle,
  ProgramDay,
  ReadinessLevel,
  Recommendation,
  SetTarget,
  SetTechnique,
  Slot,
} from '@/domain/types'
import type { WorkoutFull } from '@/data/rows'
import { byText } from '@/lib/compare'

export const newId = () => crypto.randomUUID()

/** Slots of a program day, copied with fresh ids so editing the session never edits the program. */
export function planFromDay(day: ProgramDay): Slot[] {
  return day.slots.map((s) => ({ ...s }))
}

/**
 * A slot with another exercise in it: the same sets with its own rest. The technique goes if it
 * does not suit the new one, and the range too when one goes by time and the other does not.
 */
export function withExercise(slot: Slot, from: Exercise, to: Exercise): Slot {
  const next: Slot = { ...slot, exerciseId: to.id, restSec: to.restSec }
  if (slot.technique && !techniquesFor(to).some((t) => t.id === slot.technique))
    delete next.technique
  // Chosen for the other one.
  delete next.warmup
  const kind = (e: Exercise) => (e.timed ? (e.equipment === 'cardio' ? 'cardio' : 'hold') : 'reps')
  if (kind(from) !== kind(to)) {
    const { sets, repMin, repMax } = slotFor(to)
    Object.assign(next, { repMin, repMax }, kind(to) === 'cardio' ? { sets } : null)
  }
  return next
}

export function slotFor(exercise: Exercise, partial: Partial<Slot> = {}): Slot {
  // By time, `rep` are seconds: a hold, or ten to twenty minutes of a cardio machine.
  if (exercise.timed) {
    const cardio = exercise.equipment === 'cardio'
    return {
      id: newId(),
      exerciseId: exercise.id,
      sets: cardio ? 1 : 3,
      repMin: cardio ? 600 : 30,
      repMax: cardio ? 1200 : 60,
      rir: 2,
      restSec: exercise.restSec,
      ...partial,
    }
  }
  return {
    id: newId(),
    exerciseId: exercise.id,
    sets: exercise.compound ? 4 : 3,
    repMin: exercise.compound ? 6 : 10,
    repMax: exercise.compound ? 10 : 15,
    rir: exercise.compound ? 2 : 1,
    restSec: exercise.restSec,
    ...partial,
  }
}

/**
 * Earlier sessions of one exercise, most recent first: finished workouts only, the current one
 * excluded, each with the sets the engine looks at (warm-ups out).
 */
export function historyFor(
  exerciseId: string,
  sets: readonly LoggedSet[],
  workouts: readonly WorkoutFull[],
  currentWorkoutId: string | null,
): HistorySession[] {
  const finished = new Map(
    workouts.filter((w) => w.endedAt && w.id !== currentWorkoutId).map((w) => [w.id, w]),
  )
  const byWorkout = new Map<string, LoggedSet[]>()
  for (const s of sets) {
    if (s.exerciseId !== exerciseId || s.kind === 'warmup' || s.paced) continue
    if (!finished.has(s.workoutId)) continue
    const list = byWorkout.get(s.workoutId)
    if (list) list.push(s)
    else byWorkout.set(s.workoutId, [s])
  }
  return [...byWorkout.entries()]
    .map(([wid, list]) => {
      const all = list.toSorted((a, b) => a.setIndex - b.setIndex)
      return {
        date: finished.get(wid)!.startedAt,
        sets: topSets(all),
        climb: all.filter((s) => !isMini(s)),
      }
    })
    .filter((h) => h.sets.length > 0)
    .sort((a, b) => byText(b.date, a.date))
}

/** A set this much lighter than the heaviest of its session was a ramp-up or a drop set. */
export const TOP_SET_RATIO = 0.85

/**
 * The working sets of one session. People often ramp up (30 → 40 → 50 → 60 kg) and log every
 * step as a work set, or finish with a lighter drop set: copying that pyramid into the next
 * session (plus warm-ups on top) made no sense. Only the sets within 85 % of the heaviest load
 * count; the rest are re-labelled as warm-ups. Bodyweight sets (no load) are all kept.
 */
export function topSets(sets: readonly LoggedSet[]): LoggedSet[] {
  const max = Math.max(0, ...sets.map((s) => s.weight ?? 0))
  if (max <= 0) return [...sets]
  return sets.filter((s) => (s.weight ?? 0) >= max * TOP_SET_RATIO)
}

export interface RowState {
  target: SetTarget
  /** The set as logged, when done. */
  done: LoggedSet | null
}

export interface ExerciseBlock {
  index: number
  slot: Slot
  exercise: Exercise
  recommendation: Recommendation
  rows: RowState[]
  /** Number of done work sets / planned work sets. Short sets of a technique are apart. */
  doneWork: number
  plannedWork: number
  /** Short sets that follow the last work set (drop set, rest-pause, myo-reps). */
  doneMinis: number
  plannedMinis: number
  /** The technique was not chosen: it is how the exercise was done the last time. */
  own: boolean
  /** The warm-up to choose, on or off; null where there is none, or once the work has started. */
  warmup: { sets: SetTarget[]; on: boolean } | null
}

/** Short sets are logged as `drop`: attached to the set before, they are not one more set. */
export const isMini = (s: Pick<LoggedSet, 'kind'>) => s.kind === 'drop'

/** Nothing left to do in the exercise, short sets included. */
export const blockDone = (b: ExerciseBlock) =>
  b.doneWork >= b.plannedWork && b.doneMinis >= b.plannedMinis

/** The exercise to go on with: the next one, or one that was skipped with its machine taken. */
export const nextBlock = (blocks: readonly ExerciseBlock[], index: number) =>
  blocks.find((b) => b.index > index && !blockDone(b)) ??
  blocks.find((b) => b.index < index && !b.slot.dynamic && b.doneWork === 0 && b.plannedWork > 0)

/**
 * Where to go after a work set of a superset: to the next of its exercises with sets left, in a
 * circle, and the rest comes when the round closes. Null out of a superset, or with it finished.
 */
export function nextInSuperset(
  blocks: readonly ExerciseBlock[],
  after: ExerciseBlock,
): { block: ExerciseBlock; rest: number } | null {
  const group = supersetOf(blocks, after.slot).map((b) => (b.index === after.index ? after : b))
  if (group.length < 2) return null
  const at = group.indexOf(after)
  const next = [...group.slice(at + 1), ...group.slice(0, at + 1)].find((b) => !blockDone(b))
  if (!next) return null
  const closes = group.indexOf(next) <= at
  return { block: next, rest: closes ? Math.max(...group.map((b) => b.slot.restSec)) : 0 }
}

/** The exercises done back to back with one, itself included. */
export const supersetOf = (blocks: readonly ExerciseBlock[], slot: Slot) =>
  slot.superset ? blocks.filter((b) => b.slot.superset === slot.superset && !b.slot.dynamic) : []

const LETTERS = 'ABCDEFGH'

/** What it is called, by how many take part. */
export const supersetName = (n: number) =>
  n < 3 ? 'Superserie' : n === 3 ? 'Triserie' : 'Serie gigante'

/** Where each slot goes for the exercises of a superset to be together, at its first one. */
export const supersetOrder = (plan: readonly Slot[]): number[] =>
  plan.flatMap((s, i) => {
    if (!s.superset) return [i]
    const group = plan.flatMap((o, j) => (o.superset === s.superset ? [j] : []))
    return group[0] === i ? group : []
  })

/**
 * The plan with one exercise done back to back with those others and no more (with none, on its
 * own again), next to each other. `from` says where each slot was, to move what is logged.
 */
export function groupSlots(
  plan: readonly Slot[],
  at: number,
  others: readonly number[],
): { plan: Slot[]; from: number[] } {
  const used = new Set(plan.map((s) => s.superset))
  const letter = plan[at]?.superset ?? [...LETTERS].find((l) => !used.has(l)) ?? 'A'
  const next = tidySupersets(
    plan.map((s, i) => {
      if (others.length && (i === at || others.includes(i))) return { ...s, superset: letter }
      if (s.superset !== letter || (!others.length && i !== at)) return s
      const { superset: _left, ...rest } = s
      return rest
    }),
  )
  const from = supersetOrder(next)
  return { plan: from.map((i) => next[i]!), from }
}

/** The plan without a letter left on its own: a superset takes two. */
export function tidySupersets(plan: readonly Slot[]): Slot[] {
  return plan.map((s) => {
    if (!s.superset || plan.filter((o) => o.superset === s.superset).length > 1) return s
    const { superset: _alone, ...rest } = s
    return rest
  })
}

/**
 * The rows of one exercise in the session: the engine's warm-ups and work targets, each paired
 * with the set logged for it, and the next pending work target adjusted to how the last work set
 * went. Sets logged beyond the plan (an extra set) are appended as rows of their own.
 */
export function buildBlock(args: {
  index: number
  slot: Slot
  exercise: Exercise
  history: HistorySession[]
  logged: readonly LoggedSet[]
  deload: boolean
  readiness: ReadinessLevel
  bodyweight: number | null
  /** To know which muscles the exercises already done worked. */
  lookup?: (id: string) => Pick<Exercise, 'primary'>
  /** Out of a program: with nothing chosen, each exercise is done the way it was last time. */
  free?: boolean
}): ExerciseBlock {
  const { index, logged, deload, history } = args
  const step = stepOf(args.exercise, history)
  const exercise =
    step === args.exercise.increment ? args.exercise : { ...args.exercise, increment: step }
  const own =
    args.free && !args.slot.technique && !deload ? ownTechnique(history, exercise) : undefined
  const slot = own ? { ...args.slot, technique: own } : args.slot
  // A deload week is for recovering: no techniques in it.
  const technique = deload ? undefined : slot.technique
  const {
    recommendation,
    work: workTargets,
    warmup,
  } = prescribe({ ...args, slot, exercise }, technique)
  const shaped = technique === 'pyramid' || technique === 'reverse'
  const mine = logged
    .filter((s) => s.exerciseIndex === index)
    .sort((a, b) => a.setIndex - b.setIndex)
  const warm = mine.filter((s) => s.kind === 'warmup')
  const work = mine.filter((s) => s.kind !== 'warmup' && !isMini(s))
  const minis = mine.filter(isMini)

  const rows: RowState[] = []
  const ramp = warmup?.on ? warmup.sets : []
  ramp.forEach((t, i) => {
    // With a work set done, a warm-up still pending is one that was not wanted.
    if (warm[i] || !work.length) rows.push({ target: t, done: warm[i] ?? null })
  })
  // Extra warm-ups logged beyond the suggested ramp.
  warm.slice(ramp.length).forEach((s) =>
    rows.push({
      // Ramp-up sets marked by hand may come with no suggested ramp to copy the target from.
      target: ramp[0]
        ? { ...ramp[0], setIndex: s.setIndex }
        : {
            setIndex: s.setIndex,
            kind: 'warmup',
            weight: s.weight,
            repMin: s.reps ?? 0,
            repMax: s.reps ?? 0,
            rir: 5,
          },
      done: s,
    }),
  )

  let previous: LoggedSet | null = null
  const top = Math.max(0, ...workTargets.map((t) => t.weight ?? 0))
  const count = Math.max(workTargets.length, work.length)
  for (let i = 0; i < count; i++) {
    const planned = workTargets[i] ?? workTargets[workTargets.length - 1]
    let target: SetTarget = planned
      ? { ...planned, setIndex: i }
      : {
          setIndex: i,
          kind: 'work',
          weight: null,
          repMin: slot.repMin,
          repMax: slot.repMax,
          rir: slot.rir,
        }
    const done = work[i] ?? null
    // The first pending set follows from how the previous one went.
    if (!done && previous) {
      const before = workTargets[i - 1]
      // Two sets at the top of a pyramid are straight sets: how the first went decides.
      const level = before?.weight != null && before.weight === target.weight
      target =
        shaped && before && !level
          ? nextInShape(target, before, previous, top || undefined)
          : adjustNextSet({
              target,
              done: { weight: previous.weight, reps: previous.reps, rir: previous.rir },
              increment: exercise.increment,
              floor: slot.repMin,
            })
    }
    rows.push({ target, done })
    if (done) previous = done
    else previous = null
  }

  // The short sets of the technique, from the last work set (done, or as planned).
  const plannedMinis = technique && minisOf(technique) ? (slot.minis ?? minisOf(technique)) : 0
  const lastRow = rows.at(-1)
  if ((plannedMinis || minis.length) && lastRow) {
    const lastDone = lastRow.done
    const targets = miniTargets(
      technique ?? 'drop',
      {
        weight: lastDone ? lastDone.weight : lastRow.target.weight,
        reps: lastDone?.reps ?? lastRow.target.repMin,
      },
      exercise,
      lastRow.target.setIndex + 1,
      Math.max(plannedMinis, minis.length),
    )
    let from: LoggedSet | null = null
    targets.forEach((t, i) => {
      const done = minis[i] ?? null
      // Each drop follows from the load really used in the one before.
      const target =
        !done && from && technique === 'drop'
          ? {
              ...t,
              weight: miniTargets(
                'drop',
                { weight: from.weight, reps: from.reps ?? t.repMin },
                exercise,
                t.setIndex,
                1,
              )[0]!.weight,
            }
          : t
      rows.push({ target, done })
      if (done) from = done
    })
  }

  return {
    index,
    slot,
    exercise,
    recommendation,
    rows,
    doneWork: work.length,
    plannedWork: workTargets.length,
    doneMinis: minis.length,
    plannedMinis,
    own: own != null,
    warmup: work.length ? null : warmup,
  }
}

/**
 * What the engine asks for, in the shape of the technique. A pyramid progresses on the sets at
 * its top load: the engine only looks at those, and the lighter ones are built around them, as
 * the person did them last time or by the book.
 */
function prescribe(
  args: Parameters<typeof buildBlock>[0],
  technique: SetTechnique | undefined,
): { recommendation: Recommendation; work: SetTarget[]; warmup: ExerciseBlock['warmup'] } {
  const { slot, exercise, history, deload, readiness, bodyweight } = args
  const ask = (s: Slot, h: HistorySession[]) =>
    recommend({
      slot: s,
      exercise,
      history: h,
      deload,
      readiness,
      ...(bodyweight ? { bodyweight } : {}),
    })
  if (technique !== 'pyramid' && technique !== 'reverse') {
    const r = ask(slot, history)
    return { recommendation: r, work: r.work, warmup: warmupOf(args, r.warmups, false) }
  }
  const shape = learnShape(history, technique)
  const tops = Math.min(topsOf(shape), slot.sets)
  const r = ask({ ...slot, sets: tops }, history.map(heaviestOnly))
  const work = shape
    ? shapeLike(shape, r.work, slot.sets, exercise)
    : shapeWork(
        Array.from({ length: slot.sets }, () => r.work[0]!),
        technique,
        exercise,
      )
  const first = work[0]?.weight ?? null
  const top = Math.max(0, ...work.map((t) => t.weight ?? 0))
  // A pyramid that starts light is its own warm-up. Asked for, the ramp goes up to its first set.
  const itself = first != null && first <= top * RAMP_ITSELF
  const last = history[0]?.climb
  return {
    recommendation: {
      ...r,
      message:
        r.reason === 'first_time'
          ? r.message
          : `${tops > 1 ? `En las ${tops} fuertes` : 'En la fuerte'}: ${r.message[0]!.toLowerCase()}${r.message.slice(1)}`,
      last:
        r.last && last?.length
          ? {
              date: r.last.date,
              sets: last.map((s) => ({ weight: s.weight, reps: s.reps, rir: s.rir })),
            }
          : r.last,
    },
    work,
    warmup: warmupOf(args, buildWarmups(first, exercise), itself),
  }
}

/** A pyramid whose first set is this light next to its top needs no warm-up before it. */
const RAMP_ITSELF = 0.7

/** The three heads of the shoulder are one muscle to whoever trains it. */
const groupOf = (m: Muscle) => (m.endsWith('_delts') ? 'delts' : m)

/**
 * The warm-up of an exercise: its sets, and whether they are done. It is there to choose in the
 * first exercise of each muscle, and only comes on by itself in the first one of the session:
 * halfway through, nobody is cold. The rest have none. What was done before its first set is
 * what counts, so it does not change with the exercise started.
 */
function warmupOf(
  { index, slot, exercise, logged, lookup }: Parameters<typeof buildBlock>[0],
  sets: SetTarget[],
  itself: boolean,
): { sets: SetTarget[]; on: boolean } | null {
  if (!sets.length) return null
  const mine = logged.filter((s) => s.exerciseIndex === index)
  const start = mine.reduce((m, s) => (!m || s.doneAt < m ? s.doneAt : m), '')
  const before = logged.filter(
    (s) => s.exerciseIndex !== index && s.kind !== 'warmup' && (!start || s.doneAt < start),
  )
  const muscle = exercise.primary[0]
  const worked = before.some((s) =>
    lookup?.(s.exerciseId).primary.some((m) => muscle && groupOf(m) === groupOf(muscle)),
  )
  if (worked) return null
  return { sets, on: slot.warmup ?? (!before.length && !itself) }
}

/** Seconds to rest after a set, by what comes next. */
export function restAfter(block: ExerciseBlock, set: LoggedSet, ramp = false): number {
  const { slot } = block
  // Ramp-up sets before a heavy top set get a little more than a plain warm-up.
  if (set.kind === 'warmup') return Math.min(ramp ? 90 : 60, slot.restSec)
  const mini = isMini(set)
  const minis = block.doneMinis + (mini ? 1 : 0)
  const lastWork = mini || block.doneWork + 1 >= block.plannedWork
  if (lastWork && minis < block.plannedMinis && slot.technique)
    return MINI_REST[slot.technique] ?? slot.restSec
  return slot.restSec
}

const heaviestOnly = (h: HistorySession): HistorySession => {
  const top = Math.max(0, ...h.sets.filter((s) => !isMini(s)).map((s) => s.weight ?? 0))
  return top > 0 ? { ...h, sets: h.sets.filter((s) => (s.weight ?? 0) >= top) } : h
}

/** Next set index for an exercise inside the session (warm-ups and work share one sequence). */
export function nextSetIndex(logged: readonly LoggedSet[], exerciseIndex: number): number {
  const mine = logged.filter((s) => s.exerciseIndex === exerciseIndex)
  return mine.length ? Math.max(...mine.map((s) => s.setIndex)) + 1 : 0
}

/** Work sets of one exercise done in the session, in order (for intra-session numbering). */
export function workSetsOf(logged: readonly LoggedSet[], exerciseIndex: number): LoggedSet[] {
  return logged
    .filter((s) => s.exerciseIndex === exerciseIndex && s.kind !== 'warmup' && !isMini(s))
    .sort((a, b) => a.setIndex - b.setIndex)
}

export interface QuickFill {
  /** Sets to log, in order. */
  sets: LoggedSet[]
  /** What will be logged, for the button: «3 × 60 kg × 10». */
  summary: string
  /** Copied from the last set done, or taken from the prescription. */
  source: 'last' | 'target'
}

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',')

/**
 * The work sets still pending in a block, ready to log in one tap: the same as the last work
 * set done, or the prescription when none is done yet (it needs a weight unless the exercise
 * is bodyweight or held). Null when there is nothing left or nothing sensible to copy.
 */
export function quickFill(
  block: ExerciseBlock,
  workoutId: string,
  logged: readonly LoggedSet[],
  now: Date,
): QuickFill | null {
  const pending = block.rows.filter((r) => !r.done && r.target.kind === 'work')
  if (!pending.length) return null
  // Every set of a pyramid is different: none is a copy of the one before.
  const varied = block.slot.technique === 'pyramid' || block.slot.technique === 'reverse'
  const lastDone = varied ? null : (workSetsOf(logged, block.index).at(-1) ?? null)
  const ex = block.exercise
  // Each pending set: a copy of the last one done, or its own prescription (7-6-6-6 stays so).
  let values: { weight: number | null; reps: number | null; rir: number | null }[]
  let source: QuickFill['source']
  if (lastDone && lastDone.reps != null) {
    values = pending.map(() => ({
      weight: lastDone.weight,
      reps: lastDone.reps,
      rir: lastDone.rir,
    }))
    source = 'last'
  } else {
    const firstWeight = pending.find((r) => r.target.weight != null)?.target.weight ?? null
    values = pending.map((r) => ({
      weight: ex.timed ? null : (r.target.weight ?? firstWeight),
      reps: r.target.repMin,
      rir: ex.timed ? null : r.target.rir,
    }))
    source = 'target'
    if (values.some((v) => v.weight == null) && !ex.bodyweight && !ex.timed) return null
  }
  const start = nextSetIndex(logged, block.index)
  const sets = values.map((v, i) => ({
    id: newId(),
    workoutId,
    exerciseId: ex.id,
    exerciseIndex: block.index,
    setIndex: start + i,
    kind: 'work' as const,
    ...v,
    // One second apart keeps their order when sorted by time.
    doneAt: new Date(now.getTime() + i * 1000).toISOString(),
  }))
  const reps = values.map((v) => v.reps ?? 0)
  const sameReps = reps.every((r) => r === reps[0])
  const repsText = sameReps ? String(reps[0]) : reps.join('-')
  const weights = values.map((v) => v.weight)
  const w = weights[0]
  const sameWeight = weights.every((x) => x === w)
  const what = ex.timed
    ? `${repsText} s`
    : w == null || (ex.bodyweight && w === 0) || !sameWeight
      ? `${repsText} reps`
      : sameReps
        ? `${fmt(w)} kg × ${repsText}`
        : `${fmt(w)} kg (${repsText})`
  return { sets, summary: sameReps ? `${sets.length} × ${what}` : what, source }
}
